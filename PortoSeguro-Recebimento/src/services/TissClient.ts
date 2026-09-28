import logger from '../utils/logger.js';
import { retryWithBackoff, RETRY_CONFIG } from '../utils/retry.js';
import type { Page, Locator } from 'playwright';
import { writeFileSync, mkdirSync, existsSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(import.meta.url);
const botRoot = path.resolve(__dirname, '../..');
const clinicaDownloads = require(path.join(botRoot, '..', 'lib', 'clinicaDownloads.js'));
const { isForceRedownload } = require(path.join(botRoot, '..', 'lib', 'forceRedownload.js'));

const TISS_BASE_URL = 'https://www.saudeportomed.com.br/tiss3';
const OPERADORA = 'Porto Seguro';
const LEGACY_LAYOUT = Boolean(process.env.DOWNLOADS_DIR?.trim());

function downloadsBase(): string {
  const env = process.env.DOWNLOADS_DIR?.trim();
  if (env) return path.isAbsolute(env) ? env : path.resolve(botRoot, env);
  return clinicaDownloads.resolveDownloadsRoot(botRoot);
}
const DOWNLOADS_DIR = downloadsBase();

export interface Protocolo {
  operadora: string;
  status: string;
  numeroProtocolo: string;
  numeroLote: string;
  dataRecebimento: string;
  dataPagamento: string;
}

export interface ListarProtocolosResponse {
  protocolos: Protocolo[];
  html: string;
}

export interface Convenio {
  codigo: number;
  nome: string;
}

export class TissClient {
  private cookies: string = '';
  private page: Page | null = null;
  // Subpasta da empresa atual (sanitizada) sob downloads/ — isola os XMLs de
  // cada CNPJ/clinic para nao misturar no XLSX (antes tudo caia flat em
  // downloads/ e a planilha consolidava todas as empresas).
  private empresaSubfolder: string = '';

  constructor(page?: Page) {
    this.page = page || null;
  }

  // Define a empresa atual: os proximos downloads vao para downloads/{nome}/
  setEmpresa(nomeEmpresa: string): void {
    this.empresaSubfolder = nomeEmpresa || '';
  }

  private clinicaFolder(): string {
    const fromEnv = (process.env.CLINICA_PASTA || process.env.CLINICA || '').trim();
    return fromEnv || this.empresaSubfolder || 'Fibroendoscopia';
  }

  // Diretorio efetivo: Arquivos_Dowloads_Clínicas/{clínica}/Porto Seguro/Demonstrativo de Conta
  private getEffectiveDownloadsDir(): string {
    if (LEGACY_LAYOUT) {
      return this.empresaSubfolder ? path.join(DOWNLOADS_DIR, this.empresaSubfolder) : DOWNLOADS_DIR;
    }
    return clinicaDownloads.pathDemonstrativoConta(this.clinicaFolder(), OPERADORA);
  }

  async extractCookiesFromBrowser(): Promise<void> {
    if (!this.page) {
      throw new Error('Page not set');
    }

    const context = this.page.context();
    const allCookies = await context.cookies();

    const tissCookies = allCookies.filter(c =>
      c.domain.includes('saudeportomed.com.br') ||
      c.domain.includes('portosaude.com.br') ||
      c.domain.includes('portoseguro.com.br')
    );

    this.cookies = tissCookies.map(c => `${c.name}=${c.value}`).join('; ');
    logger.info(`Cookies extraidos: ${tissCookies.length}`);
  }

  // Busca os convênios disponíveis do dropdown da página (dentro do iframe)
  async getConveniosFromPage(): Promise<Convenio[]> {
    if (!this.page) {
      throw new Error('Page not set');
    }

    const convenios: Convenio[] = [];

    // O dropdown está dentro de um iframe - precisa entrar no iframe primeiro
    const iframeElement = await this.page.$('iframe[src*="saudeportomed.com.br"]');
    if (!iframeElement) {
      logger.error('Iframe TISS nao encontrado');
      return convenios;
    }

    const iframe = await iframeElement.contentFrame();
    if (!iframe) {
      logger.error('Nao foi possivel acessar o conteudo do iframe');
      return convenios;
    }

    logger.info('Acessando iframe TISS...');

    // Tenta vários seletores possíveis dentro do iframe
    const selectors = [
      '#Convenio option',
      '#ddlConvenio option',
      '#CodigoConvenio option',
      'select[name="Convenio"] option',
      'select[name="CodigoConvenio"] option',
      'select[id*="Convenio"] option',
      'select[id*="convenio"] option',
      'select option'
    ];

    let options: Array<{ codigo: number; nome: string }> = [];

    for (const selector of selectors) {
      try {
        options = await iframe.$$eval(selector, (opts) => {
          return opts.map(opt => ({
            codigo: parseInt(opt.getAttribute('value') || '0', 10),
            nome: opt.textContent?.trim() || ''
          }));
        });

        if (options.length > 0) {
          logger.debug(`Dropdown encontrado com seletor: ${selector}`);
          break;
        }
      } catch {
        // Tenta próximo seletor
      }
    }

    // Se não encontrou, tenta pegar todos os selects do iframe
    if (options.length === 0) {
      logger.warn('Dropdown de convenio nao encontrado no iframe, buscando todos os selects...');
      try {
        const allSelects = await iframe.$$eval('select', (selects) => {
          return selects.map(sel => ({
            id: sel.id,
            name: sel.name,
            optionsCount: sel.options.length
          }));
        });
        logger.info(`Selects encontrados no iframe: ${JSON.stringify(allSelects)}`);
      } catch (e) {
        logger.error(`Erro ao buscar selects: ${(e as Error).message}`);
      }
    }

    // Filtra opções válidas (ignora "Selecione" e valores vazios)
    for (const opt of options) {
      if (opt.codigo > 0 && opt.nome) {
        convenios.push(opt);
      }
    }

    logger.info(`Convenios encontrados: ${convenios.length}`);
    convenios.forEach(c => logger.info(`  - ${c.codigo}: ${c.nome}`));

    return convenios;
  }

  private getHeaders(): Record<string, string> {
    return {
      'Accept': 'application/json, text/javascript, */*; q=0.01',
      'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7',
      'Content-Type': 'application/x-www-form-urlencoded',
      'Cookie': this.cookies,
      'Origin': 'https://www.saudeportomed.com.br',
      'Referer': 'https://www.saudeportomed.com.br/tiss3/DemonstrativosPagamentos/DemonstrativoAnaliseConta',
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
      'X-Requested-With': 'XMLHttpRequest'
    };
  }

  private ensureDownloadsDir(): void {
    const dir = this.getEffectiveDownloadsDir();
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
  }

  // Obtém o frame do iframe TISS
  private async getIframe() {
    if (!this.page) {
      throw new Error('Page not set');
    }

    const iframeElement = await this.page.$('iframe[src*="saudeportomed.com.br"]');
    if (!iframeElement) {
      throw new Error('Iframe TISS nao encontrado');
    }

    const iframe = await iframeElement.contentFrame();
    if (!iframe) {
      throw new Error('Nao foi possivel acessar o conteudo do iframe');
    }

    return iframe;
  }

  // Navega para a página de Análise de Conta dentro do iframe
  async navegarParaAnaliseConta(): Promise<boolean> {
    const iframe = await this.getIframe();

    // Verifica URL atual do iframe
    const currentUrl = iframe.url();
    logger.info(`URL atual do iframe: ${currentUrl}`);

    // Se já está na página certa, retorna
    if (currentUrl.includes('DemonstrativoAnaliseConta')) {
      logger.info('Ja esta na pagina de Analise de Conta');
      return true;
    }

    // Tenta encontrar o link/menu para Análise de Conta
    logger.info('Navegando para Analise de Conta dentro do iframe...');

    // Seletores possíveis para o menu
    const menuSelectors = [
      'a:has-text("Análise de Conta")',
      'a:has-text("Analise de Conta")',
      'a[href*="DemonstrativoAnaliseConta"]',
      'a[href*="AnaliseConta"]',
      '.menu a:has-text("Análise")',
      '#menu a:has-text("Análise")',
      'nav a:has-text("Análise")',
      'li a:has-text("Análise")',
    ];

    for (const selector of menuSelectors) {
      try {
        const link = await iframe.$(selector);
        if (link && await link.isVisible()) {
          logger.info(`Encontrado link: ${selector}`);
          await link.click();
          await iframe.waitForLoadState('networkidle', { timeout: 15000 });

          // Verifica se navegou corretamente
          const newUrl = iframe.url();
          if (newUrl.includes('DemonstrativoAnaliseConta') || newUrl.includes('AnaliseConta')) {
            logger.info(`Navegou para: ${newUrl}`);
            return true;
          }
        }
      } catch {
        // Tenta próximo seletor
      }
    }

    // Se não encontrou pelo menu, tenta navegação direta
    logger.info('Tentando navegacao direta para DemonstrativoAnaliseConta...');

    try {
      await iframe.goto(`${TISS_BASE_URL}/DemonstrativosPagamentos/DemonstrativoAnaliseConta`, {
        waitUntil: 'networkidle',
        timeout: 30000
      });

      const newUrl = iframe.url();
      logger.info(`URL apos navegacao direta: ${newUrl}`);

      if (newUrl.includes('Error') || newUrl.includes('Login')) {
        logger.error('Navegacao falhou - redirecionado para erro ou login');
        return false;
      }

      return true;
    } catch (error) {
      logger.error(`Erro na navegacao direta: ${(error as Error).message}`);
    }

    // Lista os menus disponíveis para debug
    const menus = await iframe.evaluate(() => {
      const links: string[] = [];
      document.querySelectorAll('a').forEach((a) => {
        links.push(`${a.textContent?.trim()} -> ${a.href}`);
      });
      return links.slice(0, 30);
    });
    logger.debug(`Menus disponiveis no iframe: ${JSON.stringify(menus, null, 2)}`);

    return false;
  }

  // Lista os protocolos disponíveis para um convênio/mês/ano
  async listarProtocolos(codigoConvenio: number, mes: number, ano: number): Promise<Protocolo[]> {
    const iframe = await this.getIframe();

    const timestamp = Date.now();
    const url = `${TISS_BASE_URL}/DemonstrativosPagamentos/ListarProtocolos?codigoConvenio=${codigoConvenio}&mesCompetencia=${mes}&anoCompetencia=${ano}&numeroProtocolo=&_=${timestamp}`;

    return retryWithBackoff(async () => {
      // Usa iframe.evaluate para fazer a requisição dentro do contexto do iframe (mesmo dominio)
      const html = await iframe.evaluate(async (fetchUrl) => {
        const response = await fetch(fetchUrl, {
          method: 'GET',
          credentials: 'include',
          headers: {
            'Accept': 'application/json, text/javascript, */*; q=0.01',
            'X-Requested-With': 'XMLHttpRequest'
          }
        });

        if (!response.ok) {
          throw new Error(`ListarProtocolos failed: ${response.status}`);
        }

        return await response.text();
      }, url);

      logger.debug(`ListarProtocolos HTML: ${html.substring(0, 2000)}`);
      return this.parseProtocolosHtml(html);
    }, RETRY_CONFIG.api, 'Listar protocolos');
  }

  // Parse do HTML retornado por ListarProtocolos
  private parseProtocolosHtml(html: string): Protocolo[] {
    const protocolos: Protocolo[] = [];

    // Regex para extrair linhas da tabela
    const rowRegex = /<tr[^>]*>[\s\S]*?<\/tr>/gi;
    const cellRegex = /<td[^>]*>([\s\S]*?)<\/td>/gi;

    const rows = html.match(rowRegex) || [];

    for (const row of rows) {
      // Pula header
      if (row.includes('<th')) continue;

      const cells: string[] = [];
      let match;

      while ((match = cellRegex.exec(row)) !== null) {
        // Remove tags HTML e espaços extras
        const value = match[1].replace(/<[^>]*>/g, '').trim();
        cells.push(value);
      }

      // Reset regex
      cellRegex.lastIndex = 0;

      // Espera: índice, checkbox, operadora, status, protocolo, lote, dataRecebimento, dataPagamento
      if (cells.length >= 8) {
        protocolos.push({
          operadora: cells[2] || '',
          status: cells[3] || '',
          numeroProtocolo: cells[4] || '',
          numeroLote: cells[5] || '',
          dataRecebimento: cells[6] || '',
          dataPagamento: cells[7] || ''
        });
      }
    }

    return protocolos;
  }

  // Carrega o demonstrativo (necessário antes de baixar)
  async loadDemonstrativo(protocolo: string, codigoConvenio: number): Promise<boolean> {
    const iframe = await this.getIframe();

    const timestamp = Date.now();
    const url = `${TISS_BASE_URL}/DemonstrativosPagamentos/LoadDemonstrativoAnaliseConta?protocolos=${protocolo}&codigoConvenio=${codigoConvenio}&_=${timestamp}`;

    return retryWithBackoff(async () => {
      const html = await iframe.evaluate(async (fetchUrl) => {
        const response = await fetch(fetchUrl, {
          method: 'GET',
          credentials: 'include',
          headers: {
            'Accept': 'application/json, text/javascript, */*; q=0.01',
            'X-Requested-With': 'XMLHttpRequest'
          }
        });

        if (!response.ok) {
          throw new Error(`LoadDemonstrativo failed: ${response.status}`);
        }

        return await response.text();
      }, url);

      logger.debug(`LoadDemonstrativo response: ${html.substring(0, 1000)}`);

      // Verifica se tem o link de download
      const hasDownload = html.includes('divDownloadXML') || html.includes('Download()') || html.includes('download');
      logger.debug(`Has download link: ${hasDownload}`);
      return hasDownload;
    }, RETRY_CONFIG.api, `Carregar demonstrativo ${protocolo}`);
  }

  // Baixa o XML do demonstrativo usando a UI do iframe
  async downloadXml(protocolo: string, codigoConvenio: number): Promise<string> {
    if (!this.page) {
      throw new Error('Page not set');
    }

    this.ensureDownloadsDir();

    return retryWithBackoff(async () => {
      const iframe = await this.getIframe();

      // Primeiro carrega o demonstrativo
      await this.loadDemonstrativo(protocolo, codigoConvenio);

      // Configura o handler de download antes de clicar
      const downloadPromise = this.page!.waitForEvent('download', { timeout: 30000 });

      // Tenta clicar no botão de download ou chamar a função Download()
      let downloadTriggered = false;

      // Primeiro tenta encontrar e clicar no link de download
      const downloadSelectors = [
        'a[onclick*="Download"]',
        'a:has-text("Download")',
        '#divDownloadXML a',
        '.download-link',
        'a[href*="Dowloand"]',
        'button:has-text("Download")',
        'input[value*="Download"]'
      ];

      for (const selector of downloadSelectors) {
        try {
          const downloadLink = await iframe.$(selector);
          if (downloadLink && await downloadLink.isVisible()) {
            logger.debug(`Clicando no link de download: ${selector}`);
            await downloadLink.click();
            downloadTriggered = true;
            break;
          }
        } catch {
          // Tenta próximo seletor
        }
      }

      if (!downloadTriggered) {
        // Se não encontrar o link, tenta chamar a função JavaScript diretamente
        logger.debug('Chamando funcao Download() no iframe...');
        await iframe.evaluate(() => {
          // A funcao Download() e definida pela pagina do portal (global).
          const w = window as unknown as { Download?: () => void };
          if (typeof w.Download === 'function') {
            w.Download();
          } else {
            // Tenta encontrar e clicar em qualquer elemento com onclick Download
            const el = document.querySelector('[onclick*="Download"]') as HTMLElement;
            if (el) {
              el.click();
            } else {
              throw new Error('Download function not found');
            }
          }
        });
      }

      // Aguarda o download
      const download = await downloadPromise;
      const suggestedFilename = download.suggestedFilename();
      logger.debug(`Download iniciado: ${suggestedFilename}`);

      // Salva o arquivo na subpasta da empresa. Nome DETERMINISTICO (sem timestamp):
      // re-rodar o mesmo protocolo sobrescreve o arquivo, sem duplicata (regra igual Bradesco/Sulamerica).
      const filename = `analise_conta_${codigoConvenio}_${protocolo}.xml`;
      const filepath = path.join(this.getEffectiveDownloadsDir(), filename);
      await download.saveAs(filepath);

      logger.info(`XML salvo: ${filename}`);
      return filepath;
    }, RETRY_CONFIG.api, `Download XML ${protocolo}`);
  }

  // Processa todos os protocolos de um convênio
  async processarConvenio(codigoConvenio: number, mes: number, ano: number): Promise<{ downloaded: string[]; errors: string[]; protocolos: Protocolo[] }> {
    const downloaded: string[] = [];
    const errors: string[] = [];

    logger.info(`Buscando protocolos do convenio ${codigoConvenio} (${mes}/${ano})...`);
    const protocolos = await this.listarProtocolos(codigoConvenio, mes, ano);

    if (protocolos.length === 0) {
      logger.info(`Nenhum protocolo encontrado para convenio ${codigoConvenio}`);
      return { downloaded, errors, protocolos };
    }

    logger.info(`Protocolos encontrados: ${protocolos.length}`);

    for (const protocolo of protocolos) {
      try {
        logger.info(`Baixando XML - Protocolo: ${protocolo.numeroProtocolo} | Lote: ${protocolo.numeroLote} | Pagamento: ${protocolo.dataPagamento}`);
        const filepath = await this.downloadXmlViaNavigation(protocolo.numeroProtocolo, codigoConvenio);
        downloaded.push(filepath);
      } catch (error) {
        const msg = `Erro protocolo ${protocolo.numeroProtocolo}: ${(error as Error).message}`;
        logger.error(msg);
        errors.push(msg);
      }
    }

    return { downloaded, errors, protocolos };
  }

  // Baixa o XML usando as funções JavaScript da página
  private async downloadXmlViaNavigation(protocolo: string, codigoConvenio: number): Promise<string> {
    if (!this.page) {
      throw new Error('Page not set');
    }

    this.ensureDownloadsDir();

    const iframe = await this.getIframe();

    // 1. Primeiro lista os elementos de download disponíveis na página
    const pageElements = await iframe.evaluate(() => {
      const elements: string[] = [];

      // Lista todos os elementos com onclick
      document.querySelectorAll('[onclick]').forEach((el) => {
        elements.push(`onclick: ${el.getAttribute('onclick')}`);
      });

      // Lista todos os links
      document.querySelectorAll('a').forEach((el) => {
        elements.push(`a: href=${el.href}, text=${el.textContent?.trim()}`);
      });

      // Lista todas as divs com id contendo 'download'
      document.querySelectorAll('[id*="download" i], [id*="Download" i]').forEach((el) => {
        elements.push(`div: id=${el.id}, display=${getComputedStyle(el).display}`);
      });

      return elements.slice(0, 20);
    });

    logger.debug(`Page elements: ${JSON.stringify(pageElements)}`);

    // 2. Chama LoadDemonstrativoAnaliseConta via AJAX no contexto do iframe
    const loadUrl = `${TISS_BASE_URL}/DemonstrativosPagamentos/LoadDemonstrativoAnaliseConta?protocolos=${protocolo}&codigoConvenio=${codigoConvenio}&_=${Date.now()}`;

    logger.debug(`Chamando LoadDemonstrativoAnaliseConta via AJAX...`);

    const loadResult = await iframe.evaluate(async (url) => {
      const response = await fetch(url, {
        method: 'GET',
        credentials: 'include',
        headers: {
          'Accept': '*/*',
          'X-Requested-With': 'XMLHttpRequest'
        }
      });

      if (!response.ok) {
        return { success: false, status: response.status };
      }

      const text = await response.text();
      return { success: true, status: 200, text: text.substring(0, 100) };
    }, loadUrl);

    logger.debug(`Load result: ${JSON.stringify(loadResult)}`);

    if (!loadResult.success) {
      throw new Error(`LoadDemonstrativoAnaliseConta failed: ${loadResult.status}`);
    }

    // 3. Aguarda um momento e verifica os elementos novamente
    await iframe.waitForTimeout(500);

    const pageElementsAfter = await iframe.evaluate(() => {
      const elements: string[] = [];

      // Lista elementos de download após o load
      document.querySelectorAll('[id*="download" i], [id*="Download" i]').forEach((el) => {
        elements.push(`after: id=${el.id}, display=${getComputedStyle(el).display}, html=${el.innerHTML.substring(0, 100)}`);
      });

      // Procura função Download
      elements.push(`Download function exists: ${typeof (window as any).Download === 'function'}`);

      return elements;
    });

    logger.debug(`Page elements after load: ${JSON.stringify(pageElementsAfter)}`);

    // 4. Configura o handler de download
    const downloadPromise = this.page.waitForEvent('download', { timeout: 30000 });

    // 5. Tenta chamar a função Download() do JavaScript da página
    logger.debug(`Tentando chamar Download()...`);

    await iframe.evaluate(() => {
      // Mostra a div de download se estiver escondida
      const downloadDiv = document.querySelector('#divDownloadXML') || document.querySelector('[id*="Download"]');
      if (downloadDiv) {
        (downloadDiv as HTMLElement).style.display = 'block';
      }

      // Chama a função Download se existir
      if (typeof (window as any).Download === 'function') {
        (window as any).Download();
      }
    });

    // 6. Aguarda o download
    const download = await downloadPromise;
    const suggestedFilename = download.suggestedFilename();
    logger.debug(`Download iniciado: ${suggestedFilename}`);

    // 7. Salva o arquivo na subpasta da empresa. Nome DETERMINISTICO (sem timestamp):
    // re-rodar o mesmo protocolo sobrescreve o arquivo, sem duplicata (regra igual Bradesco/Sulamerica).
    const filename = `analise_conta_${codigoConvenio}_${protocolo}.xml`;
    const filepath = path.join(this.getEffectiveDownloadsDir(), filename);
    await download.saveAs(filepath);

    logger.info(`XML salvo: ${filename}`);
    return filepath;
  }

  // Retorna a pasta de downloads da empresa atual (downloads/{nome}/)
  getDownloadsDir(): string {
    return this.getEffectiveDownloadsDir();
  }

  private getPagamentoDir(): string {
    const dir = LEGACY_LAYOUT
      ? path.join(
          this.empresaSubfolder ? path.join(DOWNLOADS_DIR, this.empresaSubfolder) : DOWNLOADS_DIR,
          'Pagamento'
        )
      : clinicaDownloads.pathDemonstrativoPagamento(this.clinicaFolder(), OPERADORA);
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
    return dir;
  }

  // ---------------------------------------------------------------------------
  // DEMONSTRATIVO DE PAGAMENTO (Pagamento-TISS)
  //
  // Fluxo CONFIRMADO ao vivo no portal (2026-07-16), pagina DIFERENTE da Analise:
  //   - Navegacao: NAO e por menu dentro do iframe. A tela abre pela PAGINA
  //     EXTERNA (portosaude) via slug `demonstrativos_pagamento-tiss`; isso gera
  //     um SSO fresco e o form aparece dentro da MESMA iframe saudeportomed
  //     (rota interna: /tiss3/DemonstrativosPagamentos/DemonstrativoPagamento).
  //   - Form (dentro do iframe): "Solicitacao de Demonstrativo de Pagamento" com
  //     select Operadora (~3: Fundacao Saude Itau / Porto Seguro / Portomed, SEM
  //     "Todos") + Mes de Competencia (2 selects: mes + ano) + botao Pesquisar.
  //   - Passo a passo (ASP.NET WebForms com POSTBACK):
  //       Pesquisar -> aparece o select "Data Pagamento" (dd/mm/yyyy) + o botao
  //       "Exibir Demonstrativo(s)"; o Pesquisar fica DESABILITADO.
  //       Para cada Data Pagamento: selecionar -> "Exibir Demonstrativo(s)" ->
  //       relatorio renderiza + link "...clique aqui." baixa o XML.
  //   - Entre buscas o form PRECISA ser resetado (botao "Limpar" reabilita o
  //     Pesquisar e limpa Data Pagamento/Exibir); senao a proxima busca trava no
  //     Pesquisar desabilitado. A data de pagamento tb sai de DENTRO do XML.
  //
  // Selects descobertos por heuristica de conteudo (o DOM do iframe e cross-origin
  // e nao pode ser lido por fora — nem via JS nem via arvore de acessibilidade;
  // a Playwright do bot le via contentFrame()). Ha dump de debug em cada passo.
  // ---------------------------------------------------------------------------

  // Rota INTERNA (dentro do iframe tiss3) da tela de Pagamento — descoberta ao
  // vivo. Navegamos o iframe DIRETO para ca (como a Analise faz com AnaliseConta),
  // em vez de deep-link na pagina externa via slug: o slug so funciona com a SPA
  // ja "aquecida" (falha como 1a navegacao pos-login, ex.: rodando Pagamento antes
  // da Analise).
  private static readonly PAGAMENTO_IFRAME_URL = `${TISS_BASE_URL}/DemonstrativosPagamentos/DemonstrativoPagamento`;

  // Faturamento (pagina externa) — usado p/ bootstrap da SPA quando nao ha iframe
  private static readonly FATURAMENTO_URL = 'https://prestadores.portosaude.com.br/portal-prestador/faturamento';

  // Snapshot de todos os <select> do iframe (id/name/opcoes) para heuristica+debug
  private async dumpSelects(): Promise<Array<{ idx: number; id: string; name: string; options: Array<{ value: string; text: string }> }>> {
    const iframe = await this.getIframe();
    return iframe.$$eval('select', (sels) =>
      sels.map((s, i) => ({
        idx: i,
        id: (s as HTMLSelectElement).id || '',
        name: (s as HTMLSelectElement).name || '',
        options: Array.from((s as HTMLSelectElement).options).map((o) => ({
          value: o.value,
          text: (o.textContent || '').trim(),
        })),
      }))
    );
  }

  // Abre a tela de Pagamento-TISS: garante a SPA/iframe TISS carregados (como a
  // Analise) e navega o IFRAME direto para a rota de Pagamento.
  async navegarParaPagamento(): Promise<boolean> {
    if (!this.page) {
      throw new Error('Page not set');
    }

    // 1) Garante que o iframe TISS esteja presente (bootstrap da SPA via Faturamento)
    const iframeOk = await this.garantirIframeTiss();
    if (!iframeOk) {
      logger.error('Pagamento: iframe TISS nao carregou (bootstrap falhou)');
      return false;
    }

    // 2) Navega o iframe DIRETO para a pagina de Pagamento (rota interna conhecida)
    logger.info('Pagamento: navegando o iframe para DemonstrativoPagamento...');
    try {
      const iframe = await this.getIframe();
      await iframe.goto(TissClient.PAGAMENTO_IFRAME_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
    } catch (e) {
      logger.warn(`Pagamento: iframe.goto falhou: ${(e as Error).message}`);
    }

    // 3) Aguarda o form de Operadora renderizar
    const ok = await this.aguardarFormPagamento(30000);
    if (!ok) {
      logger.warn('Pagamento: form de Operadora nao renderizou dentro do iframe (ver dump).');
    }
    return ok;
  }

  // Garante a SPA de Faturamento carregada e o iframe TISS presente (mesmo
  // preambulo que a Analise usa em index.ts). Idempotente — se o iframe ja existe,
  // nao faz nada.
  private async garantirIframeTiss(): Promise<boolean> {
    if (!this.page) {
      throw new Error('Page not set');
    }
    const existente = await this.page.$('iframe[src*="saudeportomed.com.br"]');
    if (existente) return true;

    logger.info('Pagamento: carregando Faturamento (bootstrap da SPA)...');
    try {
      await this.page.click('text=Faturamento', { timeout: 10000 });
    } catch {
      // fallback: navega direto para a base de Faturamento
      await this.page
        .goto(TissClient.FATURAMENTO_URL, { waitUntil: 'domcontentloaded', timeout: 30000 })
        .catch(() => {});
    }
    await this.page.waitForURL('**/tiss3/**', { timeout: 30000 }).catch(() => {});
    try {
      await this.page.waitForSelector('iframe[src*="saudeportomed.com.br"]', { timeout: 30000 });
      return true;
    } catch {
      return false;
    }
  }

  // Espera o form de pagamento (select de Operadora) renderizar dentro do iframe
  private async aguardarFormPagamento(timeoutMs: number): Promise<boolean> {
    const inicio = Date.now();
    let ultimoDump = '';
    while (Date.now() - inicio < timeoutMs) {
      try {
        const selects = await this.dumpSelects();
        ultimoDump = JSON.stringify(selects);
        const temOperadora = selects.some((s) =>
          s.options.some((o) => /porto|sa[uú]de|ita[uú]|fundac|portomed/i.test(o.text))
        );
        if (temOperadora) {
          const iframeUrl = await this.getIframe().then((f) => f.url()).catch(() => '?');
          logger.info(`Pagamento: form de Operadora renderizado (iframe: ${iframeUrl}).`);
          return true;
        }
      } catch {
        // iframe ainda navegando (SSO) — tenta de novo
      }
      const iframe = await this.getIframe().catch(() => null);
      if (iframe) await iframe.waitForTimeout(1000).catch(() => {});
      else await this.page!.waitForTimeout(1000);
    }
    logger.debug(`Pagamento: timeout aguardando form. Ultimos selects: ${ultimoDump}`);
    return false;
  }

  // Processa o Demonstrativo de Pagamento: para cada operadora do form, varre os
  // periodos e baixa o(s) XML(s) de cada Data de Pagamento retornada.
  async processarPagamento(periodos: Array<{ mes: number; ano: number; display: string }>): Promise<{ downloaded: string[]; errors: string[] }> {
    const downloaded: string[] = [];
    const errors: string[] = [];

    const iframe = await this.getIframe();

    // Descobre os selects da tela (com dump de debug)
    const selects = await this.dumpSelects();
    logger.debug(`Pagamento: selects na tela:\n${JSON.stringify(selects, null, 2)}`);

    // Heuristica: operadora = select cujas opcoes citam nomes de operadora
    const operadoraSel = selects.find((s) =>
      s.options.some((o) => /porto|sa[uú]de|ita[uú]|seguro|fundac|portomed/i.test(o.text))
    );

    if (!operadoraSel) {
      const msg = 'Pagamento: select de Operadora nao encontrado na tela (ver dump acima)';
      logger.error(msg);
      errors.push(msg);
      return { downloaded, errors };
    }

    // Opcoes validas de operadora (ignora "Selecione"/"Todos"/vazio)
    let operadoras = operadoraSel.options.filter(
      (o) => o.value && !/^selecione|^todos/i.test(o.text.trim())
    );
    logger.info(`Pagamento: ${operadoras.length} operadora(s) no form: ${operadoras.map((o) => o.text).join(' | ')}`);

    // Filtro opcional p/ validacao rapida: PAGAMENTO_OPERADORA=<substring> roda
    // so as operadoras cujo nome contem a substring (ex.: "itau" ou "fundac").
    const filtroOper = (process.env.PAGAMENTO_OPERADORA || '').trim().toLowerCase();
    if (filtroOper) {
      operadoras = operadoras.filter((o) => o.text.toLowerCase().includes(filtroOper));
      logger.info(`Pagamento: filtro PAGAMENTO_OPERADORA="${filtroOper}" -> ${operadoras.length} operadora(s): ${operadoras.map((o) => o.text).join(' | ')}`);
    }

    for (const operadora of operadoras) {
      logger.info('-'.repeat(50));
      logger.info(`Pagamento: operadora ${operadora.text}`);

      for (const periodo of periodos) {
        try {
          const ps = await this.baixarPagamentoDaCompetencia(operadora.value, operadora.text, periodo);
          downloaded.push(...ps);
        } catch (error) {
          const msg = `Pagamento: erro em ${operadora.text} (${periodo.display}): ${(error as Error).message}`;
          logger.error(msg);
          errors.push(msg);
        }
        await iframe.waitForTimeout(500);
      }
    }

    return { downloaded, errors };
  }

  // Para uma operadora + competencia: reseta o form, Pesquisa, e para CADA Data
  // de Pagamento retornada faz Exibir Demonstrativo -> baixa o XML.
  // Retorna a lista de XMLs baixados (vazia = sem movimento no periodo).
  private async baixarPagamentoDaCompetencia(
    operadoraValue: string,
    operadoraText: string,
    periodo: { mes: number; ano: number; display: string }
  ): Promise<string[]> {
    if (!this.page) {
      throw new Error('Page not set');
    }
    const paths: string[] = [];

    // 1) RESET do form (Limpar reabilita o Pesquisar e limpa Data Pagamento/Exibir
    //    da busca anterior — o form ASP.NET desabilita o Pesquisar apos pesquisar).
    await this.resetarFormPagamento();

    const iframe = await this.getIframe();
    logger.info(`  → ${operadoraText} / ${periodo.display}`);

    // 2) Seleciona a operadora (re-descobre o select no form ja limpo)
    const selects = await this.dumpSelects();
    const opSel = selects.find((s) =>
      s.options.some((o) => /porto|sa[uú]de|ita[uú]|fundac|portomed/i.test(o.text))
    );
    if (!opSel) {
      await this.dumpBotoes();
      throw new Error('select de Operadora nao encontrado no form');
    }
    await iframe.locator('select').nth(opSel.idx).selectOption(operadoraValue).catch(async () => {
      await iframe.locator('select').nth(opSel.idx).selectOption({ label: operadoraText });
    });
    await iframe.waitForTimeout(400);

    // 3) Seleciona a competencia (mes + ano)
    await this.selecionarCompetencia(periodo);

    // 4) Pesquisar (clicarPorTexto ignora botao desabilitado)
    const clicouPesquisar = await this.clicarPorTexto(['Pesquisar', 'Buscar', 'Consultar']);
    if (!clicouPesquisar) {
      await this.dumpBotoes();
      throw new Error('botao Pesquisar nao encontrado/clicavel');
    }

    // 5) Aguarda o select "Data Pagamento" popular (dd/mm/yyyy). Se nao aparecer,
    //    nao ha demonstrativo no periodo (sem movimento).
    const dataSel = await this.aguardarDataPagamento(opSel.idx, 15000);
    if (!dataSel) {
      logger.info(`  Pagamento: sem data de pagamento para ${operadoraText} ${periodo.display} (sem movimento)`);
      return paths;
    }
    const datas = dataSel.options.filter((o) => o.value && /^\d{2}\/\d{2}\/\d{4}$/.test(o.text.trim()));
    logger.info(`  Pagamento: ${datas.length} data(s) de pagamento: ${datas.map((d) => d.text).join(', ')}`);

    // 6) Para cada data: seleciona -> Exibir Demonstrativo -> clique aqui -> download
    for (const data of datas) {
      try {
        const safeData = data.text.replace(/\//g, '-');
        const safeOper = operadoraText.replace(/[\\/:*?"<>|]/g, '-').replace(/\s+/g, '_').slice(0, 40);
        const filename = `pagamento_${safeOper}_${safeData}.xml`;
        const filepath = path.join(this.getPagamentoDir(), filename);
        if (!isForceRedownload() && existsSync(filepath)) {
          logger.info(`  ⏭️ Pagamento ${data.text} já baixado (${filename})`);
          paths.push(filepath);
          continue;
        }

        await this.selecionarDataPagamento(data.text);
        await iframe.waitForTimeout(500);

        // remove link "clique aqui" antigo para so pegar o desta exibicao
        await iframe
          .evaluate(() => {
            document.querySelectorAll('a').forEach((a) => {
              if (/clique aqui/i.test(a.textContent || '')) a.remove();
            });
          })
          .catch(() => {});

        let exibiu = await this.clicarExibirDemonstrativo();
        if (!exibiu) {
          await iframe.waitForTimeout(1000);
          exibiu = await this.clicarExibirDemonstrativo();
        }
        if (!exibiu) {
          await this.dumpBotoes();
          throw new Error('botao Exibir Demonstrativo nao encontrado');
        }
        await iframe.waitForTimeout(3000);

        // O link "clique aqui" fica OCULTO (so aparece com relatorioAberto=true).
        // Mais confiavel: chamar a funcao Download() do frame pai direto. Fallback:
        // clicar no elemento "clique aqui" se estiver visivel.
        const downloadPromise = this.page.waitForEvent('download', { timeout: 30000 });
        const info = await this.dispararDownloadPagamento();
        logger.info(`Pagamento: funcao de download chamada: ${info.chamou ?? '(nenhuma)'}`);
        logger.debug(`Pagamento: fn src: ${info.funcSrc}`);

        let download = await downloadPromise.catch(() => null);
        if (!download) {
          const link = await this.acharLinkDownload(8000);
          if (link) {
            const dp2 = this.page.waitForEvent('download', { timeout: 20000 });
            await link.click();
            download = await dp2.catch(() => null);
          }
        }
        if (!download) {
          logger.warn(`Pagamento: download NAO disparou. fn=${info.chamou} src=${info.funcSrc} div=${info.divHtml}`);
          await this.dumpLinksEframes();
          throw new Error(`download nao disparou apos Exibir (${data.text})`);
        }

        await download.saveAs(filepath);
        logger.info(`  Pagamento XML salvo: ${filename}`);
        paths.push(filepath);

        await iframe.waitForTimeout(800);
      } catch (error) {
        logger.error(`  Pagamento: erro na data ${data.text}: ${(error as Error).message}`);
      }
    }

    return paths;
  }

  // Reseta o form para uma nova busca RE-NAVEGANDO o iframe (form 100% fresco).
  // Mais confiavel que o botao "Limpar" num form ASP.NET com postback: o Limpar
  // deixava estado antigo vazar (ex.: a Data Pagamento de 01/2026 aparecia em
  // 02/2026). Fallback: Limpar.
  private async resetarFormPagamento(): Promise<void> {
    try {
      const iframe = await this.getIframe();
      await iframe.goto(TissClient.PAGAMENTO_IFRAME_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
      if (await this.aguardarFormPagamento(20000)) return;
    } catch (e) {
      logger.warn(`Pagamento: reset via iframe.goto falhou: ${(e as Error).message}`);
    }
    logger.debug('Pagamento: fallback — reset via Limpar...');
    await this.clicarPorTexto(['Limpar']);
    await this.aguardarFormPagamento(10000);
  }

  // Chama a funcao Download() do frame pai (DemonstrativoPagamento) direto — o
  // link "clique aqui" fica oculto ate relatorioAberto=true. Retorna o nome da
  // funcao chamada + fonte/HTML para diagnostico.
  private async dispararDownloadPagamento(): Promise<{ chamou: string | null; funcSrc: string; divHtml: string }> {
    const fr =
      this.page!.frames().find((f) => f.url().includes('DemonstrativoPagamento')) || (await this.getIframe());
    return fr.evaluate(() => {
      const w = window as unknown as Record<string, unknown>;
      // Garante que o codigo enxergue o relatorio como aberto (o link so aparece
      // com relatorioAberto=true; a funcao de download pode checar isso).
      try {
        (w as { relatorioAberto?: boolean }).relatorioAberto = true;
      } catch {
        /* ignore */
      }
      const candidatos = Object.keys(w).filter((k) => /download|baixar/i.test(k) && typeof w[k] === 'function');
      const nomes = ['Download', 'DownloadXML', 'DownloadXml', 'BaixarXML', 'baixarXml', 'baixarXML', ...candidatos];
      let chamou: string | null = null;
      let funcSrc = '';
      for (const n of nomes) {
        if (typeof w[n] === 'function') {
          funcSrc = `${n}: ${String(w[n]).slice(0, 300)}`;
          try {
            (w[n] as () => void)();
            chamou = n;
          } catch (e) {
            chamou = `ERRO:${n}:${(e as Error).message}`;
          }
          break;
        }
      }
      const div = Array.from(document.querySelectorAll('div')).find((d) => /download do xml/i.test(d.textContent || ''));
      const divHtml = div ? String(div.outerHTML).slice(0, 400) : '(div nao encontrada)';
      return { chamou, funcSrc, divHtml };
    });
  }

  // Procura o link/elemento de download ("clique aqui") em TODOS os frames
  // saudeportomed. NAO restringe a <a> — o "clique aqui" do pai pode ser span/
  // label com onclick. Retorna o Locator ou null.
  private async acharLinkDownload(timeoutMs: number): Promise<Locator | null> {
    const inicio = Date.now();
    while (Date.now() - inicio < timeoutMs) {
      const frames = this.page!.frames().filter((f) => f.url().includes('saudeportomed'));
      for (const fr of frames) {
        try {
          // qualquer elemento com o texto "clique aqui" (span/a/label/...)
          const porTexto = fr.getByText('clique aqui', { exact: false }).first();
          if ((await porTexto.count()) > 0 && (await porTexto.isVisible())) {
            return porTexto;
          }
          // fallback: <a> que aponte para download de XML
          const alt = fr
            .locator('a[href*="XML" i], a[href*="Download" i], a[onclick*="XML" i], a[onclick*="Download" i]')
            .first();
          if ((await alt.count()) > 0 && (await alt.isVisible())) {
            return alt;
          }
        } catch {
          // frame pode ter navegado — ignora
        }
      }
      await this.page!.waitForTimeout(1000);
    }
    return null;
  }

  // Dump RICO de cada frame saudeportomed: qualquer elemento (qualquer tag) que
  // mencione clique/baixar/download/xml, com tag+onclick+href (diagnostico).
  private async dumpLinksEframes(): Promise<void> {
    try {
      const frames = this.page!.frames().filter((f) => f.url().includes('saudeportomed'));
      logger.warn(`Pagamento: pos-Exibir — ${frames.length} frame(s) saudeportomed:`);
      for (const fr of frames) {
        try {
          const alvos = await fr.evaluate(() => {
            const re = /clique|baixar|download|\.xml|xml/i;
            const out: string[] = [];
            document.querySelectorAll('*').forEach((el) => {
              const t = (el.textContent || '').trim();
              const oc = el.getAttribute('onclick') || '';
              const hf = el.getAttribute('href') || '';
              if ((re.test(t.slice(0, 80)) || re.test(oc) || re.test(hf)) && el.children.length <= 2) {
                out.push(`<${el.tagName}> text="${t.slice(0, 50)}" onclick="${oc.slice(0, 70)}" href="${hf.slice(0, 70)}"`);
              }
            });
            return out.slice(0, 20);
          });
          logger.warn(`  frame ...${fr.url().slice(-50)} -> ${alvos.length} alvo(s):\n${JSON.stringify(alvos, null, 2)}`);
        } catch (e) {
          logger.warn(`  frame ...${fr.url().slice(-50)} dump falhou: ${(e as Error).message}`);
        }
      }
    } catch (e) {
      logger.warn(`Pagamento: dumpLinksEframes falhou: ${(e as Error).message}`);
    }
  }

  // Espera o select "Data Pagamento" (dd/mm/yyyy) aparecer apos o Pesquisar.
  private async aguardarDataPagamento(
    operadoraIdx: number,
    timeoutMs: number
  ): Promise<{ idx: number; options: Array<{ value: string; text: string }> } | null> {
    const inicio = Date.now();
    while (Date.now() - inicio < timeoutMs) {
      const selects = await this.dumpSelects().catch(() => []);
      const dataSel = selects.find(
        (s) => s.idx !== operadoraIdx && s.options.some((o) => /^\d{2}\/\d{2}\/\d{4}$/.test(o.text.trim()))
      );
      if (dataSel) return { idx: dataSel.idx, options: dataSel.options };
      const iframe = await this.getIframe().catch(() => null);
      if (iframe) await iframe.waitForTimeout(1000).catch(() => {});
      else await this.page!.waitForTimeout(1000);
    }
    return null;
  }

  // Dump de botoes/inputs do iframe (diagnostico quando um botao nao e achado)
  private async dumpBotoes(): Promise<void> {
    try {
      const iframe = await this.getIframe();
      const btns = await iframe.$$eval('button, input[type=button], input[type=submit], a', (els) =>
        els.slice(0, 40).map((e) => {
          const el = e as HTMLElement;
          const any = el as unknown as { type?: string; value?: string; disabled?: boolean };
          return `${el.tagName}[type=${any.type || ''}] value="${any.value || ''}" text="${(el.textContent || '').trim().slice(0, 30)}" disabled=${!!any.disabled} vis=${!!el.offsetParent}`;
        })
      );
      logger.warn(`Pagamento: botoes/inputs no iframe:\n${JSON.stringify(btns, null, 2)}`);
    } catch (e) {
      logger.warn(`Pagamento: dumpBotoes falhou: ${(e as Error).message}`);
    }
  }

  // Seleciona a competencia no form (suporta select combinado MM/AAAA ou mes+ano separados)
  private async selecionarCompetencia(periodo: { mes: number; ano: number }): Promise<void> {
    const iframe = await this.getIframe();
    const selects = await this.dumpSelects();

    const mm = String(periodo.mes).padStart(2, '0');
    const ano = String(periodo.ano);
    const combinado = `${mm}/${ano}`;

    // (a) select combinado "MM/AAAA"
    const selCombinado = selects.find((s) => s.options.some((o) => o.text.trim() === combinado || o.value === combinado));
    if (selCombinado) {
      const opt = selCombinado.options.find((o) => o.text.trim() === combinado || o.value === combinado)!;
      await iframe.locator('select').nth(selCombinado.idx).selectOption(opt.value);
      logger.debug(`Pagamento: competencia combinada ${combinado}`);
      return;
    }

    // (b) select de mes (1-12 ou nomes) + select de ano (AAAA)
    const meses = ['', 'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
    const nomeMes = meses[periodo.mes];

    const selMes = selects.find((s) =>
      s.options.some((o) => {
        const t = o.text.trim().toLowerCase();
        return t === mm || t === String(periodo.mes) || t === nomeMes;
      })
    );
    if (selMes) {
      const opt = selMes.options.find((o) => {
        const t = o.text.trim().toLowerCase();
        return t === mm || t === String(periodo.mes) || t === nomeMes;
      })!;
      await iframe.locator('select').nth(selMes.idx).selectOption(opt.value);
      logger.debug(`Pagamento: mes ${opt.text}`);
    } else {
      logger.warn(`Pagamento: select de mes nao encontrado para ${mm}`);
    }

    const selAno = selects.find((s) => s.options.some((o) => o.text.trim() === ano || o.value === ano));
    if (selAno && selAno.idx !== selMes?.idx) {
      const opt = selAno.options.find((o) => o.text.trim() === ano || o.value === ano)!;
      await iframe.locator('select').nth(selAno.idx).selectOption(opt.value);
      logger.debug(`Pagamento: ano ${ano}`);
    } else if (!selAno) {
      logger.warn(`Pagamento: select de ano nao encontrado para ${ano}`);
    }
  }

  // Seleciona data no select DataPagamento (Playwright + fallback JS p/ postback ASP.NET)
  private async selecionarDataPagamento(dataText: string): Promise<void> {
    const iframe = await this.getIframe();
    const dataSelector = 'select#DataPagamento, select[name="DataPagamento"]';
    try {
      await iframe.locator(dataSelector).first().selectOption({ label: dataText }, { timeout: 8000 });
      return;
    } catch (e) {
      logger.warn(`  Pagamento: selectOption falhou para ${dataText} (${(e as Error).message}); tentando via JS...`);
    }
    const ok = await iframe.evaluate((dt) => {
      const sel = document.querySelector('#DataPagamento, select[name="DataPagamento"]') as HTMLSelectElement | null;
      if (!sel) return false;
      for (const opt of Array.from(sel.options)) {
        if (opt.text.trim() === dt) {
          sel.value = opt.value;
          sel.dispatchEvent(new Event('change', { bubbles: true }));
          return true;
        }
      }
      return false;
    }, dataText);
    if (!ok) {
      throw new Error(`nao foi possivel selecionar a data ${dataText}`);
    }
  }

  // Clica em Exibir Demonstrativo — tenta visivel primeiro, depois forca via JS
  // (o portal ASP.NET as vezes deixa o botao com vis=false apos postback).
  private async clicarExibirDemonstrativo(): Promise<boolean> {
    const ok = await this.clicarPorTexto(['Exibir Demonstrativo', 'Exibir Demonstrativos', 'Exibir', 'Visualizar']);
    if (ok) return true;
    const iframe = await this.getIframe();
    return iframe.evaluate(() => {
      const candidatos = Array.from(document.querySelectorAll('input[type="button"], input[type="submit"], button, a'));
      for (const el of candidatos) {
        const val = ((el as HTMLInputElement).value || el.textContent || '').trim();
        if (/exibir demonstrativo/i.test(val)) {
          (el as HTMLElement).click();
          return true;
        }
      }
      return false;
    });
  }

  // Clica no primeiro botao/link/input cujo texto casa (dentro do iframe)
  private async clicarPorTexto(textos: string[]): Promise<boolean> {
    const iframe = await this.getIframe();
    for (const texto of textos) {
      const seletores = [
        `button:has-text("${texto}")`,
        `a:has-text("${texto}")`,
        `input[type="button"][value*="${texto}" i]`,
        `input[type="submit"][value*="${texto}" i]`,
      ];
      for (const sel of seletores) {
        try {
          const el = iframe.locator(sel).first();
          // ignora elemento ausente, invisivel ou DESABILITADO (ex.: o Pesquisar
          // fica cinza apos uma busca — clicar nele travaria 30s esperando ficar
          // clicavel). timeout curto no click e rede de seguranca extra.
          if ((await el.count()) > 0 && (await el.isVisible()) && (await el.isEnabled())) {
            await el.click({ timeout: 8000 });
            logger.debug(`Pagamento: clicou em "${texto}" (${sel})`);
            return true;
          }
        } catch {
          // tenta proximo
        }
      }
    }
    return false;
  }
}
