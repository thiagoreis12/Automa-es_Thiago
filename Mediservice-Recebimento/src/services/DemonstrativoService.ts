import type { Page, Frame } from 'playwright';
import AdmZip from 'adm-zip';
import { logger } from '@utils/logger';
import { sanitizeForFilename } from '@utils/sanitize';
import * as fs from 'fs';
import * as path from 'path';

interface DownloadResult {
  success: boolean;
  filePath?: string;
  error?: string;
  noFiles?: boolean;
  // O form do modulo NAO renderizou (iframe da Analise ou form Angular do
  // Pagamento). Isto NAO e "sem dados" — e sinal de sessao morta/instabilidade
  // do portal. Existe para o chamador NAO confundir com mes sem movimento.
  renderFailed?: boolean;
}

export interface PagamentoHTMLEntry {
  numeroProtocolo: string;
  dataPagamento: string;
  numeroGuia?: string;
}

/**
 * Serviço para download de Demonstrativo de Contas XML
 */
export class DemonstrativoService {
  private readonly page: Page;

  constructor(page: Page) {
    this.page = page;
  }

  /**
   * Obtém o frame do iframe de demonstrativo
   */
  private async getIframe(): Promise<Frame> {
    await this.page.waitForSelector('iframe[src*="redireciona"], iframe[src*="cadastro"], iframe[src*="Demonstrativo"]', { timeout: 15000 });
    await this.page.waitForTimeout(2000);

    const frames = this.page.frames();
    logger.debug(`Total de frames encontrados: ${frames.length}`);

    for (const frame of frames) {
      const url = frame.url();
      logger.debug(`Frame URL: ${url}`);

      if (url === 'about:blank' || url === '') {
        continue;
      }

      if (url.includes('Demonstrativo') || url.includes('cadastro') || url.includes('redireciona') || url.includes('Analise')) {
        logger.info(`Frame de demonstrativo encontrado: ${url}`);
        return frame;
      }
    }

    const iframeElement = await this.page.$('iframe[src*="redireciona"], iframe[src*="cadastro"]');
    if (iframeElement) {
      const src = await iframeElement.getAttribute('src');
      logger.debug(`Iframe element src: ${src}`);

      const contentFrame = await iframeElement.contentFrame();
      if (contentFrame) {
        logger.info('Frame obtido via contentFrame()');
        return contentFrame;
      }
    }

    throw new Error('Não foi possível encontrar o iframe do demonstrativo');
  }

  /**
   * Probe de saúde da sessão no módulo de ANÁLISE: confirma que o form do
   * iframe (campo de período) realmente renderiza. O /home pode passar com
   * uma sessão velha enquanto o iframe ASP da Análise não sobe — este check
   * pega esse caso. Pressupõe que a página já está no módulo de Análise.
   */
  async analiseFormRenderiza(timeoutMs = 20000): Promise<boolean> {
    try {
      const frame = await this.getIframe();
      const campo = await frame
        .waitForSelector('input[type="text"], input[name*="periodo"], input[id*="periodo"]', { timeout: timeoutMs })
        .catch(() => null);
      return campo !== null;
    } catch {
      return false;
    }
  }

  /**
   * Probe de saúde da sessão no módulo de PAGAMENTO: confirma que o form
   * Angular (campo mm/aaaa) renderiza. Pressupõe que a página já está no
   * módulo de Pagamento.
   */
  async pagamentoFormRenderiza(timeoutMs = 20000): Promise<boolean> {
    const campo = await this.page
      .waitForSelector('input[placeholder="mm/aaaa"]', { timeout: timeoutMs })
      .catch(() => null);
    return campo !== null;
  }

  /**
   * Gera Demonstrativo de Análise de Conta Médica XML
   */
  async gerarDemonstrativoXML(periodo: string, _cnpj: string, nomeEmpresa: string, _versaoTiss: 'TISS401' | 'TISS402' = 'TISS402'): Promise<DownloadResult> {
    try {
      logger.info(`Buscando demonstrativos - Período: ${periodo}`);

      const frame = await this.getIframe();

      // 1. Preenche o período — ESPERA o form do iframe renderizar. O getIframe
      // pode devolver o frame do redirecionador (redireciona_wps.asp) ANTES de
      // ele carregar o form real da Analise; sem esperar, o campo "nao e
      // encontrado" e o download falha (visto ao varrer mes a mes). Se mesmo
      // apos a espera o campo nao aparecer, tratamos como "sem dados" (nao erro).
      const inputPeriodo = await frame
        .waitForSelector('input[type="text"], input[name*="periodo"], input[id*="periodo"]', { timeout: 15000 })
        .catch(() => null);
      if (inputPeriodo) {
        await inputPeriodo.fill(periodo);
        logger.info(`Período preenchido: ${periodo}`);
      } else {
        // ATENCAO: um mes SEM MOVIMENTO ainda renderiza o form e cai no ramo
        // "Qtde=0" mais abaixo. Se o CAMPO nao renderiza, o problema e outro
        // (sessao morta / iframe ASP nao subiu / portal instavel) — NAO e "sem
        // dados". Antes isto retornava noFiles:true e MASCARAVA sessao expirada
        // como mes vazio (varria 6 meses "vazios" silenciosamente).
        logger.error('Campo de período da Análise NÃO renderizou — NÃO é "sem dados", é sessão/instabilidade do portal');
        return { success: false, error: 'ANALISE_FORM_NAO_RENDERIZOU', renderFailed: true };
      }

      // 2. Seleciona "Contas com Glosa"
      const checkGlosa = await frame.$('input[type="checkbox"]');
      if (checkGlosa) {
        const isChecked = await checkGlosa.isChecked();
        if (!isChecked) {
          await checkGlosa.check();
          logger.info('Contas com Glosa selecionado');
        }
      }

      // 3. Seleciona versão TISS 4.02
      const radioTiss = await frame.$('#rdoVersaoTISS402, input[id*="VersaoTISS402"]');
      if (radioTiss) {
        await radioTiss.click();
        logger.info('Versão TISS 4.02 selecionada');
      }

      await frame.waitForTimeout(500);

      // 4. Clica no botão "Listar arquivos XML"
      // IMPORTANTE: o .catch(()=>null) evita que, se abortarmos antes (botão não
      // encontrado / mês sem dados), esta promise vire um unhandledRejection 30s
      // depois e derrube o processo inteiro (acontecia ao varrer mês a mês).
      const context = this.page.context();
      const newPagePromise = context.waitForEvent('page', { timeout: 30000 }).catch(() => null);

      const btnListar = await frame.$('input[value*="Listar"], input[value*="XML"], input[type="button"], img[onclick*="listar"], img[alt*="Listar"]');

      if (btnListar) {
        await btnListar.click();
        logger.info('Botão "Listar arquivos XML" clicado');
      } else {
        const anyButton = await frame.$('input[type="button"], input[type="submit"], img[onclick]');
        if (anyButton) {
          await anyButton.click();
          logger.info('Botão de ação clicado');
        } else {
          throw new Error('Botão de listar não encontrado');
        }
      }

      // 5. Aguarda a nova aba abrir
      logger.info('Aguardando nova aba abrir...');
      const newPage = await newPagePromise;
      if (!newPage) {
        return { success: true, filePath: '', noFiles: true };
      }

      let attempts = 0;
      while (newPage.url() === 'about:blank' && attempts < 20) {
        await newPage.waitForTimeout(500);
        attempts++;
      }

      logger.info(`Nova aba aberta: ${newPage.url()}`);

      await newPage.waitForLoadState('domcontentloaded');
      await newPage.waitForLoadState('networkidle');
      await newPage.waitForTimeout(2000);

      // 6. Extrai os parâmetros
      const formParams = await newPage.evaluate(`
        (function() {
          function getValue(id) {
            var el = document.getElementById(id);
            return el ? el.value : '';
          }
          return {
            txtIdSolic: getValue('txtIdSolic'),
            txtQtdeXML: getValue('txtQtdeXML')
          };
        })()
      `) as { txtIdSolic: string; txtQtdeXML: string };

      logger.info(`Parâmetros extraídos: IdSolic=${formParams.txtIdSolic}, Qtde=${formParams.txtQtdeXML}`);

      if (!formParams.txtIdSolic) {
        await newPage.close();
        return { success: false, error: 'Parâmetros de download não encontrados' };
      }

      // Verificar se há arquivos disponíveis
      if (formParams.txtQtdeXML === '0' || formParams.txtQtdeXML === '') {
        logger.info('Nenhum arquivo disponível para este período');
        await newPage.close();
        return { success: true, filePath: '', noFiles: true };
      }

      // 7. Faz download
      const downloadedFiles: string[] = [];
      const downloadLinks = await newPage.$$('a[onclick*="abrirArquivoXML"], td.icone a, a[id^="lnkBaixar"]');
      logger.info(`Encontrados ${downloadLinks.length} links de download`);

      for (let i = 0; i < downloadLinks.length; i++) {
        try {
          logger.info(`Baixando arquivo ${i + 1} de ${downloadLinks.length}...`);

          const downloadPromise = newPage.waitForEvent('download', { timeout: 60000 });
          await downloadLinks[i].click();

          const download = await downloadPromise;

          // Subpasta por empresa: downloads/{empresa}/Analise/ — isola os XMLs
          // (e o Excel gerado ao lado) de cada CNPJ quando varias empresas rodam
          // no mesmo dia. Sanitiza o nome pois pode conter "/" e espacos, que
          // quebrariam o path.join com ENOENT.
          const nomeEmpresaSafe = sanitizeForFilename(nomeEmpresa);
          const downloadDir = path.join(process.cwd(), 'downloads', nomeEmpresaSafe, 'Analise');
          if (!fs.existsSync(downloadDir)) {
            fs.mkdirSync(downloadDir, { recursive: true });
          }

          const [mes, ano] = periodo.split('/');
          const fileName = `Analise_conta_${nomeEmpresaSafe}_${mes}_${ano}${downloadLinks.length > 1 ? `_${i + 1}` : ''}.xml`;
          const filePath = path.join(downloadDir, fileName);
          await download.saveAs(filePath);

          logger.info(`XML salvo: ${filePath}`);
          downloadedFiles.push(filePath);

        } catch (downloadError) {
          logger.warn(`Erro no download ${i + 1}: ${downloadError}`);
        }
      }

      await newPage.close();

      if (downloadedFiles.length > 0) {
        return { success: true, filePath: downloadedFiles.join(', ') };
      }

      return { success: false, error: 'Não foi possível baixar nenhum arquivo' };

    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      logger.error(`Erro ao gerar demonstrativo: ${errorMsg}`);
      return { success: false, error: errorMsg };
    }
  }

  /**
   * Gera Demonstrativo de Pagamento XML.
   *
   * O portal modernizou este modulo: nao e mais o iframe ASP legado, e sim um
   * formulario Angular nativo (TISS 4.03). Fluxo: preencher periodo (mm/aaaa),
   * marcar o radio 4.03.00 e clicar "Gerar Arquivo XML", que dispara o download
   * de um ZIP contendo o(s) XML(s). O ZIP e extraido e removido, mantendo o XML.
   */
  async gerarDemonstrativoPagamentoXML(periodo: string, _cnpj: string, nomeEmpresa: string, _versaoTiss: 'TISS401' | 'TISS402' = 'TISS402'): Promise<DownloadResult> {
    try {
      logger.info(`Gerando demonstrativo de pagamento - Período: ${periodo}`);
      const page = this.page;

      // Aguarda o formulario Angular renderizar (campo de periodo com placeholder
      // mm/aaaa). Se NAO renderizar, isto NAO e "sem dados" — e sessao morta /
      // instabilidade. Retorna renderFailed (antes estourava um timeout cru que
      // o chamador nao distinguia de erro de rede).
      const campoPagamento = await page
        .waitForSelector('input[placeholder="mm/aaaa"]', { timeout: 20000 })
        .catch(() => null);
      if (!campoPagamento) {
        logger.error('Form de Pagamento (mm/aaaa) NÃO renderizou — NÃO é "sem dados", é sessão/instabilidade do portal');
        return { success: false, error: 'PAGAMENTO_FORM_NAO_RENDERIZOU', renderFailed: true };
      }

      // 1. Preenche o periodo com eventos que o Angular reconhece
      const periodoOk = await page.evaluate((val) => {
        const inp = document.querySelector('input[placeholder="mm/aaaa"]') as HTMLInputElement | null;
        if (!inp) return false;
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!;
        setter.call(inp, val);
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        inp.dispatchEvent(new Event('change', { bubbles: true }));
        inp.dispatchEvent(new Event('blur', { bubbles: true }));
        return true;
      }, periodo);
      if (periodoOk) {
        logger.info(`Período preenchido: ${periodo}`);
      } else {
        logger.warn('Campo de período (mm/aaaa) não encontrado');
      }

      // 2. Marca a versao TISS 4.03.00 (radio por value, o id e dinamico)
      const radio = page.locator('input[type="radio"][value="4.03.00"]');
      if (await radio.count()) {
        await radio.first().check().catch(() => {});
        logger.info('Versão TISS 4.03 selecionada');
      }

      await page.waitForTimeout(1000);

      // 3. Clica "Gerar Arquivo XML" (direto, sem "Consultar" - este abre um modal)
      //    e captura o download do ZIP.
      const gerar = page.locator('button:has-text("Gerar Arquivo XML")').first();
      if (!(await gerar.isEnabled().catch(() => false))) {
        logger.info('Botão "Gerar Arquivo XML" desabilitado - provável ausência de dados no período');
        return { success: true, filePath: '', noFiles: true };
      }

      const downloadPromise = page.waitForEvent('download', { timeout: 30000 }).catch(() => null);
      await gerar.click();
      logger.info('Botão "Gerar Arquivo XML" clicado');
      const download = await downloadPromise;

      if (!download) {
        logger.info('Nenhum download gerado - sem dados de pagamento no período');
        return { success: true, filePath: '', noFiles: true };
      }

      // 4. Salva o ZIP e extrai o(s) XML
      // Subpasta por empresa: downloads/{empresa}/Pagamento/ — mesmo isolamento
      // por CNPJ da analise. Sanitiza o nome (pode conter "/" e espacos).
      const nomeEmpresaSafe = sanitizeForFilename(nomeEmpresa);
      const downloadDir = path.join(process.cwd(), 'downloads', nomeEmpresaSafe, 'Pagamento');
      if (!fs.existsSync(downloadDir)) {
        fs.mkdirSync(downloadDir, { recursive: true });
      }

      const [mes, ano] = periodo.split('/');
      const zipPath = path.join(downloadDir, `Pagamento_${nomeEmpresaSafe}_${mes}_${ano}.zip`);
      await download.saveAs(zipPath);
      logger.info(`ZIP de pagamento salvo: ${zipPath}`);

      const downloadedFiles: string[] = [];
      try {
        const zip = new AdmZip(zipPath);
        const xmlEntries = zip.getEntries().filter((e) => /\.xml$/i.test(e.entryName));
        xmlEntries.forEach((entry, i) => {
          const suffix = xmlEntries.length > 1 ? `_${i + 1}` : '';
          const xmlName = `Pagamento_conta_${nomeEmpresaSafe}_${mes}_${ano}${suffix}.xml`;
          const xmlPath = path.join(downloadDir, xmlName);
          fs.writeFileSync(xmlPath, entry.getData());
          downloadedFiles.push(xmlPath);
          logger.info(`XML de pagamento extraído: ${xmlPath}`);
        });
      } catch (zipErr) {
        logger.warn(`Falha ao extrair ZIP de pagamento: ${zipErr instanceof Error ? zipErr.message : zipErr}`);
      } finally {
        try { fs.unlinkSync(zipPath); } catch { /* mantém se falhar */ }
      }

      if (downloadedFiles.length === 0) {
        return { success: false, error: 'ZIP de pagamento sem XML dentro' };
      }

      logger.info(`Pagamento: ${downloadedFiles.length} XML extraído(s)`);
      return { success: true, filePath: downloadedFiles.join(', ') };

    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      logger.error(`Erro ao gerar demonstrativo de pagamento: ${errorMsg}`);
      return { success: false, error: errorMsg };
    }
  }

  /**
   * Extrai datas de pagamento do HTML (fallback quando XML não disponível)
   * Fluxo: Consultar → nova aba (Imprimir_Demonstrativo) → scrape HTML
   */
  async extrairDadosPagamentoHTML(periodo: string): Promise<{ success: boolean; entries: PagamentoHTMLEntry[]; error?: string }> {
    try {
      logger.info(`Extraindo dados de pagamento via HTML - Período: ${periodo}`);

      const frame = await this.getIframe();

      // 1. Preenche o período
      const inputPeriodo = await frame.$('input#txtPeriodo, input[name="txtPeriodo"], input[type="text"]');
      if (inputPeriodo) {
        await inputPeriodo.fill(periodo);
        logger.info(`Período preenchido: ${periodo}`);
      } else {
        logger.warn('Campo de período não encontrado');
      }

      // Seleciona versão TISS 4.02 (obrigatório para Consultar)
      const radioTiss = await frame.$('#rdoVersaoTISS402, input[id*="VersaoTISS402"]');
      if (radioTiss) {
        await radioTiss.click();
        logger.info('Versão TISS 4.02 selecionada');
      }

      await frame.waitForTimeout(500);

      // 2. Clica no botão "Consultar" (abre nova aba com página de impressão)
      const context = this.page.context();
      const newPagePromise = context.waitForEvent('page', { timeout: 15000 }).catch(() => null);

      const btnConsultar = await frame.$('input[name="btnConsultar"], input[value*="Consultar"]');
      if (!btnConsultar) {
        throw new Error('Botão "Consultar" não encontrado');
      }

      await btnConsultar.click();
      logger.info('Botão "Consultar" clicado - aguardando nova aba...');

      // 3. Aguarda nova aba abrir
      const newPage = await newPagePromise;
      if (!newPage) {
        logger.info('Nenhuma nova aba aberta após Consultar');
        return { success: true, entries: [] };
      }

      let attempts = 0;
      while (newPage.url() === 'about:blank' && attempts < 30) {
        await newPage.waitForTimeout(500);
        attempts++;
      }

      logger.info(`Nova aba aberta: ${newPage.url()}`);

      try {
        await newPage.waitForLoadState('load', { timeout: 30000 });
      } catch {
        logger.warn('Timeout no load, tentando domcontentloaded...');
        try {
          await newPage.waitForLoadState('domcontentloaded', { timeout: 10000 });
        } catch {
          logger.warn('Timeout no domcontentloaded também');
        }
      }

      await newPage.waitForTimeout(3000);

      // 4. Extrai dados de pagamento via JavaScript no contexto da página
      // Usa string para evitar que TypeScript/tsx injete __name no evaluate
      // Estrutura TISS: cada dígito está em <td> dentro de <table class="CaixaDeTexto">
      const entries = await newPage.evaluate(`(function() {
        var results = [];

        function extractCaixaTexto(cell) {
          var innerTable = cell.querySelector('table');
          if (!innerTable) return (cell.textContent || '').trim();

          var topTds = innerTable.querySelectorAll(':scope > tbody > tr > td');
          if (topTds.length === 0) return (cell.textContent || '').trim();

          var result = '';
          for (var i = 0; i < topTds.length; i++) {
            var td = topTds[i];
            var caixa = td.querySelector('table.CaixaDeTexto');
            if (caixa) {
              var digits = caixa.querySelectorAll('td');
              for (var j = 0; j < digits.length; j++) {
                var t = (digits[j].textContent || '').trim();
                if (t && t !== '\\u00a0') result += t;
              }
            } else {
              var t2 = (td.textContent || '').trim();
              if (t2) result += t2;
            }
          }
          return result;
        }

        var titulosCells = document.querySelectorAll('td.Frame1Titulo');
        var titulos = Array.from(titulosCells);

        var dataPagamento = '';
        for (var i = 0; i < titulos.length; i++) {
          var text = (titulos[i].textContent || '').trim();
          if (text.indexOf('Data do Pagamento') >= 0 || text.indexOf('Data Pagamento') >= 0) {
            var parentRow = titulos[i].closest('tr');
            if (parentRow) {
              var nextRow = parentRow.nextElementSibling;
              if (nextRow) {
                var descCells = nextRow.querySelectorAll('td.Frame1Descricao');
                if (descCells.length > 0) {
                  var rawDate = extractCaixaTexto(descCells[0]);
                  if (rawDate.length === 8 && /^\\d{8}$/.test(rawDate)) {
                    dataPagamento = rawDate.slice(0, 2) + '/' + rawDate.slice(2, 4) + '/' + rawDate.slice(4);
                  } else if (rawDate.indexOf('/') >= 0) {
                    dataPagamento = rawDate;
                  } else {
                    dataPagamento = rawDate;
                  }
                }
              }
            }
          }
        }

        var protocolos = [];
        for (var i = 0; i < titulos.length; i++) {
          var text = (titulos[i].textContent || '').trim();
          if (text.indexOf('Protocolo') >= 0) {
            var parentRow = titulos[i].closest('tr');
            if (parentRow) {
              var nextRow = parentRow.nextElementSibling;
              if (nextRow) {
                var descCells = nextRow.querySelectorAll('td.Frame1Descricao');
                for (var j = 0; j < descCells.length; j++) {
                  var val = extractCaixaTexto(descCells[j]);
                  if (val && /^\\d{4,20}$/.test(val)) {
                    protocolos.push(val);
                  }
                }
              }
            }
          }
        }

        var guias = [];
        for (var i = 0; i < titulos.length; i++) {
          var text = (titulos[i].textContent || '').trim();
          if (text.indexOf('Guia') >= 0 && text.indexOf('Operadora') >= 0) {
            var parentRow = titulos[i].closest('tr');
            if (parentRow) {
              var nextRow = parentRow.nextElementSibling;
              if (nextRow) {
                var descCells = nextRow.querySelectorAll('td.Frame1Descricao');
                for (var j = 0; j < descCells.length; j++) {
                  var val = extractCaixaTexto(descCells[j]);
                  if (val && /^\\d{4,20}$/.test(val)) {
                    guias.push(val);
                  }
                }
              }
            }
          }
        }

        if (dataPagamento) {
          if (protocolos.length > 0) {
            for (var i = 0; i < protocolos.length; i++) {
              results.push({
                numeroProtocolo: protocolos[i],
                dataPagamento: dataPagamento,
                numeroGuia: guias[i] || undefined
              });
            }
          } else if (guias.length > 0) {
            for (var i = 0; i < guias.length; i++) {
              results.push({
                numeroProtocolo: '',
                dataPagamento: dataPagamento,
                numeroGuia: guias[i]
              });
            }
          } else {
            results.push({
              numeroProtocolo: 'global',
              dataPagamento: dataPagamento
            });
          }
        }

        return results;
      })()`) as PagamentoHTMLEntry[];

      await newPage.close();

      logger.info(`Extraídas ${entries.length} entradas de pagamento do HTML`);

      return { success: true, entries };

    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      logger.error(`Erro ao extrair dados de pagamento HTML: ${errorMsg}`);
      return { success: false, entries: [], error: errorMsg };
    }
  }
}
