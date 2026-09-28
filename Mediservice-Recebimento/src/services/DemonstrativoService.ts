import type { Page, Frame } from 'playwright';
import AdmZip from 'adm-zip';
import { logger } from '@utils/logger';
import { sanitizeForFilename } from '@utils/sanitize';
import { decryptMediserviceAES, parseMediserviceKeyResponse } from './MediserviceCrypto.js';
import { mediserviceApi } from './MediserviceApi.js';
import * as fs from 'fs';
import * as path from 'path';
import { config } from '@config/index.js';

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

interface PagamentoApiResponse {
  StatusCode?: number;
  Data?: { Zipbase64?: string } | string;
  Message?: string;
  EncryptedData?: boolean;
}

/**
 * Serviço para download de Demonstrativo de Contas XML
 */
export class DemonstrativoService {
  private readonly page: Page;

  constructor(page: Page) {
    this.page = page;
  }

  /** Converte mm/aaaa para o intervalo DD/MM/YYYY esperado pela API Angular. */
  private periodoToPagamentoDates(periodo: string): { dtInicial: string; dtFinal: string } {
    const [mes, ano] = periodo.split('/');
    const month = mes.padStart(2, '0');
    const lastDay = new Date(Number(ano), Number(month), 0).getDate();
    return {
      dtInicial: `01/${month}/${ano}`,
      dtFinal: `${String(lastDay).padStart(2, '0')}/${month}/${ano}`,
    };
  }

  /** Aguarda o token OAuth do modulo Angular (localStorage privateStorage). */
  private async waitForPrivateToken(timeoutMs = 20000): Promise<boolean> {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const status = await this.page.evaluate(() => {
        try {
          const raw = localStorage.getItem('privateStorage');
          if (!raw) return { ok: false, expired: false };
          const data = JSON.parse(raw) as { accessToken?: string; url?: string; expiresIn?: string };
          if (!data.accessToken || !data.url) return { ok: false, expired: false };
          const expired = new Date().getTime() > new Date(new Date(data.expiresIn!).getTime()).getTime() - 60000;
          return { ok: !expired, expired };
        } catch {
          return { ok: false, expired: false };
        }
      });
      if (status.ok) return true;
      if (status.expired) {
        logger.warn('Token OAuth do Pagamento expirado — sessão precisa ser renovada (npm run dev -- --login --company=...)');
        return false;
      }
      await this.page.waitForTimeout(500);
    }
    return false;
  }

  /** Aguarda o spinner Angular sumir antes de clicar nos botoes. */
  private async waitForLoaderHidden(timeoutMs = 20000): Promise<void> {
    await this.page
      .locator('.app-loader')
      .first()
      .waitFor({ state: 'hidden', timeout: timeoutMs })
      .catch(() => {});
  }

  /** Salva ZIP base64 da API e extrai XML(s) para a pasta de pagamento. */
  private savePagamentoZipBase64(
    zipBase64: string,
    periodo: string,
    nomeEmpresa: string
  ): DownloadResult {
    const nomeEmpresaSafe = sanitizeForFilename(nomeEmpresa);
    const downloadDir = path.join(config.downloadsDir, config.pastasDemonstrativo.pagamento);
    if (!fs.existsSync(downloadDir)) {
      fs.mkdirSync(downloadDir, { recursive: true });
    }

    const [mes, ano] = periodo.split('/');
    const bytes = Buffer.from(zipBase64, 'base64');

    // O Consultar → Arquivo XML as vezes devolve o XML cru em vez do ZIP; sem
    // esse desvio o AdmZip estourava e o mes era descartado como falha.
    if (!(bytes[0] === 0x50 && bytes[1] === 0x4b)) {
      if (!/<\s*(\w+:)?mensagemTISS[\s>]/i.test(bytes.toString('utf8', 0, 4096))) {
        return { success: false, error: 'Retorno de pagamento não é ZIP nem XML TISS' };
      }
      const xmlPath = path.join(downloadDir, `Pagamento_conta_${nomeEmpresaSafe}_${mes}_${ano}.xml`);
      fs.writeFileSync(xmlPath, bytes);
      logger.info(`XML de pagamento salvo (sem ZIP): ${xmlPath}`);
      return { success: true, filePath: xmlPath };
    }

    const zipPath = path.join(downloadDir, `Pagamento_${nomeEmpresaSafe}_${mes}_${ano}.zip`);
    fs.writeFileSync(zipPath, bytes);
    logger.info(`ZIP de pagamento salvo (API base64): ${zipPath}`);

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
      try {
        fs.unlinkSync(zipPath);
      } catch {
        /* mantém se falhar */
      }
    }

    if (downloadedFiles.length === 0) {
      return { success: false, error: 'ZIP de pagamento sem XML dentro' };
    }

    logger.info(`Pagamento: ${downloadedFiles.length} XML extraído(s)`);
    return { success: true, filePath: downloadedFiles.join(', ') };
  }

  /**
   * Chama a API REST do portal e descriptografa a resposta (EncryptedData).
   */
  private async fetchPagamentoXmlViaBrowser(
    dtInicial: string,
    dtFinal: string,
    versaoXml = '4.03.00'
  ): Promise<PagamentoApiResponse | null> {
    const storageCreds = await this.page.evaluate(() => {
      try {
        const raw = localStorage.getItem('privateStorage');
        if (!raw) return null;
        const storage = JSON.parse(raw) as { accessToken?: string; url?: string; apiKey?: string };
        if (!storage.accessToken || !storage.url) return null;
        return { accessToken: storage.accessToken, url: storage.url, apiKey: storage.apiKey };
      } catch {
        return null;
      }
    });
    if (!storageCreds) return null;

    const creds = {
      ...storageCreds,
      apiKey: storageCreds.apiKey || mediserviceApi.getApiKey() || undefined,
    };

    const apiUrl = `${creds.url}/MediServiceWSCredenciado/api/v1/extrato/demonstrativo_pagamento/xml/encrypted`;
    const keyUrl = `${creds.url}/institucional/WSInstitucional/api/v1/img/svg`;
    const body = { Versao_Xml: versaoXml, Dt_Inicial: dtInicial, Dt_Final: dtFinal };
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${creds.accessToken}`,
      Origin: 'https://www.mediservice.com.br',
      Referer: 'https://www.mediservice.com.br/',
    };
    if (creds.apiKey) headers['x-api-key'] = creds.apiKey;

    try {
      const ctx = this.page.context();
      const keyResp = await ctx.request.get(keyUrl, { headers });
      const keyStr = parseMediserviceKeyResponse(await keyResp.text());

      const resp = await ctx.request.post(apiUrl, { headers, data: body });
      const json = (await resp.json()) as PagamentoApiResponse;
      return this.decryptPagamentoApiResponse(json, keyStr);
    } catch (reqErr) {
      logger.warn(`API pagamento via context.request falhou: ${reqErr instanceof Error ? reqErr.message : reqErr}`);
      return null;
    }
  }

  private decryptPagamentoApiResponse(json: PagamentoApiResponse, keyStr: string): PagamentoApiResponse {
    if (!json.EncryptedData && typeof json.Data !== 'string') return json;

    let data: { Zipbase64?: string } | undefined;
    if (typeof json.Data === 'string' && json.Data.length > 0) {
      try {
        const decrypted = decryptMediserviceAES(json.Data, keyStr);
        data = JSON.parse(decrypted) as { Zipbase64?: string };
        logger.debug(`Pagamento Data descriptografado — Zipbase64=${!!data?.Zipbase64}`);
      } catch (err) {
        logger.warn(`Falha ao descriptografar Data pagamento: ${err instanceof Error ? err.message : err}`);
      }
    }
    if (!data?.Zipbase64 && typeof json.Message === 'string' && json.Message.length > 0) {
      try {
        const decryptedMsg = decryptMediserviceAES(json.Message, keyStr);
        logger.debug(`Pagamento Message descriptografado: ${decryptedMsg.slice(0, 120)}`);
        try {
          data = JSON.parse(decryptedMsg) as { Zipbase64?: string };
        } catch {
          /* Message e texto, nao JSON */
        }
      } catch {
        /* ignore */
      }
    }
    return { StatusCode: json.StatusCode, Data: data };
  }

  private extractZipBase64(data: unknown): string | undefined {
    if (!data || typeof data !== 'object') return undefined;
    const d = data as Record<string, unknown>;
    if (typeof d.Zipbase64 === 'string') return d.Zipbase64;
    if (d.Data && typeof d.Data === 'object') {
      return (d.Data as { Zipbase64?: string }).Zipbase64;
    }
    return undefined;
  }

  /** Fluxo alternativo: Consultar → modal → Arquivo XML (quando Gerar direto falha). */
  private async tryPagamentoViaConsultarModal(): Promise<string | null> {
    const consultar = this.page.locator('button:has-text("Consultar")').first();
    if (!(await consultar.count())) return null;

    logger.info('Tentando pagamento via Consultar → modal → Arquivo XML...');
    await consultar.click({ force: true });
    await this.waitForLoaderHidden(30000);
    await this.page.waitForTimeout(2000);

    const semDados = this.page.getByText('Não existe demonstrativo de pagamento', { exact: false });
    if (await semDados.count()) {
      logger.info('Consultar: portal indica ausência de demonstrativo no período');
      return null;
    }

    const arquivoXml = this.page.locator('button:has-text("Arquivo XML")').first();
    if (!(await arquivoXml.isVisible().catch(() => false))) {
      logger.info('Consultar: modal sem botão Arquivo XML');
      return null;
    }

    // O portal entrega esse arquivo de tres jeitos diferentes dependendo do mes:
    // blob via URL.createObjectURL, download nativo, ou nova aba. Escutar so o
    // blob fazia o robo perder o arquivo e concluir "sem movimento".
    await this.setupPagamentoZipCapture();
    const downloadPromise = this.page.waitForEvent('download', { timeout: 45000 }).catch(() => null);
    const novaAbaPromise = this.page.context().waitForEvent('page', { timeout: 45000 }).catch(() => null);

    await arquivoXml.click({ force: true });

    const download = await downloadPromise;
    if (download) {
      const tmp = await download.path();
      if (tmp) {
        logger.info('Arquivo de pagamento capturado via download nativo');
        return fs.readFileSync(tmp).toString('base64');
      }
    }

    const doBlob = await this.awaitPagamentoZipCapture();
    if (doBlob) return doBlob;

    const novaAba = await novaAbaPromise;
    if (novaAba) {
      const conteudo = await novaAba.content().catch(() => null);
      await novaAba.close().catch(() => {});
      // Uma pagina de erro do portal tambem tem "<" — exigir a raiz TISS evita
      // gravar HTML de erro com extensao .xml e contar como download bem-sucedido.
      if (conteudo && /<\s*(\w+:)?mensagemTISS[\s>]/i.test(conteudo)) {
        logger.info('Arquivo de pagamento capturado via nova aba');
        return Buffer.from(conteudo, 'utf8').toString('base64');
      }
      if (conteudo) {
        logger.warn('Consultar: nova aba não continha XML TISS — descartada');
      }
    }

    return null;
  }
  private async setupPagamentoZipCapture(timeoutMs = 45000): Promise<void> {
    await this.page.evaluate(({ timeout }) => {
      const w = window as Window & {
        __pagamentoZipResolve?: (v: string | null) => void;
        __pagamentoZipPromise?: Promise<string | null>;
      };
      const origCreateObjectURL = URL.createObjectURL.bind(URL);
      URL.createObjectURL = function (blob: Blob) {
        const url = origCreateObjectURL(blob);
        if (blob && blob.size > 50 && w.__pagamentoZipResolve) {
          const reader = new FileReader();
          reader.onloadend = () => {
            URL.createObjectURL = origCreateObjectURL;
            const result = reader.result as string | null;
            const b64 = result?.includes(',') ? result.split(',')[1]! : null;
            w.__pagamentoZipResolve?.(b64);
            w.__pagamentoZipResolve = undefined;
          };
          reader.readAsDataURL(blob);
        }
        return url;
      };
      w.__pagamentoZipPromise = new Promise<string | null>((resolve) => {
        w.__pagamentoZipResolve = resolve;
        setTimeout(() => resolve(null), timeout);
      });
    }, { timeout: timeoutMs });
  }

  private async awaitPagamentoZipCapture(): Promise<string | null> {
    return this.page.evaluate(async () => {
      const w = window as Window & { __pagamentoZipPromise?: Promise<string | null> };
      if (!w.__pagamentoZipPromise) return null;
      return w.__pagamentoZipPromise;
    });
  }

  private processPagamentoApiResponse(
    json: PagamentoApiResponse | null,
    periodo: string,
    nomeEmpresa: string
  ): DownloadResult | null {
    if (!json) return null;

    const zipBase64 = this.extractZipBase64(json.Data);
    if (zipBase64) {
      return this.savePagamentoZipBase64(zipBase64, periodo, nomeEmpresa);
    }

    if (json.EncryptedData || (json.StatusCode === 500 && typeof json.Data === 'string')) {
      logger.debug('API pagamento retornou payload criptografado — tentando descriptografia');
      return null;
    }

    if (json.StatusCode && json.StatusCode !== 200) {
      if (json.EncryptedData || typeof json.Data === 'string') {
        return null;
      }
      const msg = json.Message && json.Message.length < 200 ? json.Message : 'sem detalhe legível';
      // Só 204 significa "nao ha demonstrativo". 5xx e erro do servidor e nao pode
      // virar "sem movimento" no relatorio — isso mascarava meses que tinham dados.
      if (json.StatusCode >= 500) {
        logger.error(`API pagamento falhou com StatusCode=${json.StatusCode} (${msg}) — NÃO é ausência de dados`);
        return { success: false, error: `PAGAMENTO_API_${json.StatusCode}` };
      }
      logger.info(`API pagamento retornou StatusCode=${json.StatusCode} — ${msg}`);
      return { success: true, filePath: '', noFiles: true };
    }

    return null;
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

          const nomeEmpresaSafe = sanitizeForFilename(nomeEmpresa);
          const downloadDir = path.join(config.downloadsDir, config.pastasDemonstrativo.conta);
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
   * O portal modernizou este modulo: formulario Angular nativo (TISS 4.03).
   * O botao "Gerar Arquivo XML" NAO dispara download nativo do browser — a API
   * POST .../demonstrativo_pagamento/xml retorna JSON com Zipbase64, que o Angular
   * converte em blob. Capturamos a resposta da API (ou chamamos fetch direto).
   */
  async gerarDemonstrativoPagamentoXML(periodo: string, _cnpj: string, nomeEmpresa: string, _versaoTiss: 'TISS401' | 'TISS402' = 'TISS402'): Promise<DownloadResult> {
    try {
      logger.info(`Gerando demonstrativo de pagamento - Período: ${periodo}`);
      const page = this.page;

      const campoPagamento = await page
        .waitForSelector('input[placeholder="mm/aaaa"]', { timeout: 20000 })
        .catch(() => null);
      if (!campoPagamento) {
        logger.error('Form de Pagamento (mm/aaaa) NÃO renderizou — NÃO é "sem dados", é sessão/instabilidade do portal');
        return { success: false, error: 'PAGAMENTO_FORM_NAO_RENDERIZOU', renderFailed: true };
      }

      const aceitarCookies = page.locator('button:has-text("Aceitar cookies")').first();
      if (await aceitarCookies.isVisible({ timeout: 3000 }).catch(() => false)) {
        await aceitarCookies.click();
        await page.waitForTimeout(500);
      }

      const tokenOk = await this.waitForPrivateToken();
      if (!tokenOk) {
        logger.error('Token OAuth expirado/ausente — re-login necessário antes de baixar pagamento');
        return { success: false, error: 'PAGAMENTO_TOKEN_EXPIRADO', renderFailed: true };
      }

      const campoPeriodo = page.locator('input[placeholder="mm/aaaa"]').first();
      await campoPeriodo.click();
      await campoPeriodo.fill('');
      await campoPeriodo.pressSequentially(periodo, { delay: 80 });
      await campoPeriodo.press('Tab');
      await page.waitForTimeout(500);

      const periodoLido = await campoPeriodo.inputValue().catch(() => '');
      if (periodoLido.includes(periodo.split('/')[0]) && periodoLido.includes(periodo.split('/')[1])) {
        logger.info(`Período preenchido: ${periodoLido}`);
      } else {
        logger.warn(`Campo período pode não ter sido preenchido corretamente (lido: "${periodoLido}")`);
      }

      const radio = page.locator('input[type="radio"][value="4.03.00"]');
      if (await radio.count()) {
        await radio.first().check().catch(() => {});
        logger.info('Versão TISS 4.03 selecionada');
      }

      await page.waitForTimeout(1000);
      await this.waitForLoaderHidden();

      const { dtInicial, dtFinal } = this.periodoToPagamentoDates(periodo);
      logger.info(`Intervalo API pagamento: ${dtInicial} a ${dtFinal}`);

      // Consultar ANTES de "Gerar Arquivo XML": o Gerar dispara um refresh de token
      // que o portal nao completa ("Erro ao atualizar token") e joga a SPA de volta
      // pra /home. Depois disso o Consultar roda numa pagina morta e o mes inteiro
      // era reportado como "sem movimento" mesmo tendo demonstrativo.
      const zipFromConsultar = await this.tryPagamentoViaConsultarModal();
      if (zipFromConsultar) {
        logger.info('ZIP capturado via Consultar → modal');
        return this.savePagamentoZipBase64(zipFromConsultar, periodo, nomeEmpresa);
      }

      const gerar = page.locator('button:has-text("Gerar Arquivo XML")').first();
      if (!(await gerar.isEnabled().catch(() => false))) {
        logger.info('Botão "Gerar Arquivo XML" desabilitado - provável ausência de dados no período');
        return { success: true, filePath: '', noFiles: true };
      }

      const zipWaitMs = Math.max(config.browser.portalNavTimeout, 120000);
      await this.setupPagamentoZipCapture(zipWaitMs);
      await gerar.click({ force: true });
      logger.info(
        `Botão "Gerar Arquivo XML" clicado — aguardando ZIP (até ${Math.round(zipWaitMs / 1000)}s, portal lento)...`
      );

      const zipFromBlob = await this.awaitPagamentoZipCapture();
      if (zipFromBlob) {
        logger.info('ZIP capturado via blob do portal');
        return this.savePagamentoZipBase64(zipFromBlob, periodo, nomeEmpresa);
      }

      await this.waitForLoaderHidden(5000);
      const jsonDirect = await this.fetchPagamentoXmlViaBrowser(dtInicial, dtFinal);
      const fromDirect = this.processPagamentoApiResponse(jsonDirect, periodo, nomeEmpresa);
      if (fromDirect?.filePath) return fromDirect;

      // Falha de servidor precisa subir como falha: se virasse noFiles, o mes
      // entraria no relatorio como "sem movimento" e o erro sumiria.
      if (fromDirect && !fromDirect.success) return fromDirect;

      if (fromDirect?.noFiles) return fromDirect;

      logger.info('Nenhum ZIP retornado — sem dados de pagamento no período');
      return { success: true, filePath: '', noFiles: true };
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
