import { Page } from 'playwright';
import AdmZip from 'adm-zip';
import { logger } from '../utils/logger.js';
import { config, getDatasConsulta } from '../config/index.js';
import * as fs from 'fs';
import * as path from 'path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const clinicaDownloads = require(path.join(process.cwd(), '..', 'lib', 'clinicaDownloads.js'));

const LEGACY_LAYOUT = Boolean(process.env.DOWNLOADS_DIR?.trim());

/** DP = pagamento, DC = análise. Padrão: tenta os dois (DP pode não existir em algumas datas). */
function tiposDemonstrativo(): Array<'DP' | 'DC'> {
  const envRaw = process.env.SULAMERICA_TIPOS;
  if (envRaw === undefined || envRaw.trim() === '') {
    return ['DP', 'DC'];
  }
  const parts = envRaw.trim().split(/[,;\s]+/).filter(Boolean).map((s) => s.toUpperCase());
  const valid = parts.filter((t) => t === 'DP' || t === 'DC') as Array<'DP' | 'DC'>;
  if (!valid.length) {
    throw new Error('SULAMERICA_TIPOS não contém DP nem DC válidos');
  }
  return valid;
}

// DP (Demonstrativo de Pagamento) e DC (Demonstrativo de Conta)
export function pastaPorTipo(tipo: 'DP' | 'DC'): string {
  return tipo === 'DP'
    ? clinicaDownloads.PASTA_DEMONSTRATIVO_PAGAMENTO
    : clinicaDownloads.PASTA_DEMONSTRATIVO_CONTA;
}

export interface IDemonstrativoResult {
  temDemonstrativo: boolean;
  pagamentosTotal: any;
  glosas: any;
  pagamentosMes: any;
  solicitacoes: any[];
  xmls: Array<{
    tipo: 'DP' | 'DC';
    dataPagamento: string;
    conteudo: string;
  }>;
}

export class DemonstrativoService {
  private page: Page;
  private codigoPrestador: string;
  private baseUrl: string;
  private subDir: string;

  constructor(page: Page, codigoPrestador: string, subDir: string = '') {
    this.page = page;
    this.codigoPrestador = codigoPrestador;
    this.baseUrl = config.urls.base;
    // Subpasta por empresa (ex.: o id do CNPJ). Isola os XMLs/ZIPs de cada
    // empresa em downloads/{data}/{subDir}/ para nao misturar CNPJs quando
    // varias empresas rodam no mesmo dia.
    this.subDir = subDir;
  }

  /**
   * Executa todas as APIs em ordem para obter os demonstrativos
   * Usa as datas configuradas no .env (DATE_MODE, DATE_INITIAL, DATE_FINAL)
   */
  public async executarFluxoCompleto(
    dataInicio?: string,
    dataFim?: string
  ): Promise<IDemonstrativoResult> {
    // Usa datas do config se não forem passadas
    const datas = getDatasConsulta();
    const inicio = dataInicio || datas.dataInicio;
    const fim = dataFim || datas.dataFim;

    logger.info('='.repeat(50));
    logger.info('Iniciando fluxo de APIs do Demonstrativo');
    logger.info(`Período: ${inicio} até ${fim}`);
    logger.info('='.repeat(50));

    const result: IDemonstrativoResult = {
      temDemonstrativo: false,
      pagamentosTotal: null,
      glosas: null,
      pagamentosMes: null,
      solicitacoes: [],
      xmls: [],
    };

    // Passo 1: Navegar até a página de demonstrativos (necessário para ativar a sessão das APIs)
    logger.info('Passo 1: Navegando até a página de demonstrativos...');
    await this.navegarParaDemonstrativos();
    logger.info('  → Página carregada');

    // Passo 2: Obter pagamentos totais
    logger.info('Passo 2: Obtendo pagamentos totais...');
    result.pagamentosTotal = await this.obterPagamentosTotal(inicio, fim);
    const totalPagamentos = this.contarRegistros(result.pagamentosTotal);
    logger.info(`  → ${totalPagamentos} registro(s) encontrado(s)`);

    // Passo 3: Obter glosas
    logger.info('Passo 3: Obtendo glosas...');
    result.glosas = await this.obterGlosas(inicio, fim);
    const totalGlosas = this.contarRegistros(result.glosas);
    logger.info(`  → ${totalGlosas} registro(s) encontrado(s)`);

    // Passo 4: Obter pagamentos do mês
    logger.info('Passo 4: Obtendo pagamentos do mês...');
    result.pagamentosMes = await this.obterPagamentosMes(inicio, fim);
    const totalPagamentosMes = this.contarRegistros(result.pagamentosMes);
    logger.info(`  → ${totalPagamentosMes} registro(s) encontrado(s)`);

    // Passo 5: Consultar solicitações por data
    const datasPagamento = this.extrairDatasPagamento(result.pagamentosMes);
    logger.info(`Passo 5: Consultando solicitações (${datasPagamento.length} data(s) de pagamento)...`);

    for (const dataPagamento of datasPagamento) {
      const solicitacao = await this.consultarSolicitacao(dataPagamento);
      const totalSolicitacao = this.contarRegistros(solicitacao);
      result.solicitacoes.push({ dataPagamento, dados: solicitacao });
      logger.info(`  → Data ${dataPagamento}: ${totalSolicitacao} registro(s) encontrado(s)`);
    }

    const tipos = tiposDemonstrativo();
    logger.info(
      `Passo 6: Baixando XMLs (${tipos.join(' + ')}) para ${datasPagamento.length} data(s)...`
    );
    result.temDemonstrativo = datasPagamento.length > 0;

    let xmlsDownloaded = 0;
    for (const dataPagamento of datasPagamento) {
      for (const tipo of tipos) {
        logger.info(`  → Baixando XML ${tipo} para ${dataPagamento}...`);
        const xml = await this.baixarXML(tipo, dataPagamento);
        if (xml && typeof xml === 'string' && xml.length > 0) {
          result.xmls.push({ tipo, dataPagamento, conteudo: xml });
          xmlsDownloaded++;
          logger.info(`    ✓ XML ${tipo} ${dataPagamento} baixado (${xml.length} bytes)`);
        } else {
          logger.warn(`    ✗ XML ${tipo} ${dataPagamento} não encontrado`);
        }
      }
    }

    // Salva os XMLs em arquivos
    if (result.xmls.length > 0) {
      logger.info('Salvando XMLs na pasta downloads...');
      await this.salvarXMLs(result.xmls);
    }

    logger.info('='.repeat(50));
    logger.info('Fluxo de APIs concluído!');
    logger.info(`Total de XMLs baixados: ${xmlsDownloaded} arquivo(s)`);
    logger.info(`  - DP: ${result.xmls.filter(x => x.tipo === 'DP').length} arquivo(s)`);
    logger.info(`  - DC: ${result.xmls.filter(x => x.tipo === 'DC').length} arquivo(s)`);
    logger.info('='.repeat(50));

    return result;
  }

  /**
   * Conta registros em uma resposta da API
   */
  private contarRegistros(data: any): number {
    if (!data) return 0;

    // Se for array, retorna length
    if (Array.isArray(data)) {
      return data.length;
    }

    // Se for objeto, procura por propriedades comuns que contenham listas
    if (typeof data === 'object') {
      // Verifica propriedades comuns
      const props = ['pagamentos', 'glosas', 'registros', 'lista', 'items', 'data', 'resultado'];
      for (const prop of props) {
        if (data[prop] && Array.isArray(data[prop])) {
          return data[prop].length;
        }
      }

      // Se tiver total/count, usa esse valor
      if (typeof data.total === 'number') return data.total;
      if (typeof data.count === 'number') return data.count;
      if (typeof data.quantidade === 'number') return data.quantidade;

      // Se não encontrar lista, conta como 1 registro (o próprio objeto)
      return 1;
    }

    return 0;
  }

  /**
   * Passo 0: Navega até a página de demonstrativos para ativar a sessão das APIs
   */
  private async navegarParaDemonstrativos(): Promise<void> {
    const url = `${this.baseUrl}/prestador/servicos-medicos/demonstrativos-tiss-3/demonstrativo-de-pagamento/`;
    await this.page.goto(url, { waitUntil: 'domcontentloaded' });
    // Aguarda um pouco para a página carregar completamente
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }

  /**
   * Passo 2: Obtém total de pagamentos
   */
  private async obterPagamentosTotal(dataInicio: string, dataFim: string): Promise<any> {
    return await this.chamarApiCommon('DEMONSTRATIVO_PAGAMENTO', 'OBTER_PAGAMENTOS_TOTAL', {
      'data-inicio': dataInicio,
      'data-fim': dataFim,
    });
  }

  /**
   * Passo 3: Obtém glosas
   */
  private async obterGlosas(dataInicio: string, dataFim: string): Promise<any> {
    return await this.chamarApiCommon('DEMONSTRATIVO_PAGAMENTO', 'OBTER_GLOSA', {
      'data-inicio': dataInicio,
      'data-fim': dataFim,
    });
  }

  /**
   * Passo 4: Obtém pagamentos do mês
   */
  private async obterPagamentosMes(dataInicio: string, dataFim: string): Promise<any> {
    return await this.chamarApiCommon('DEMONSTRATIVO_PAGAMENTO', 'OBTER_PAGAMENTOS_MES', {
      'data-inicio': dataInicio,
      'data-fim': dataFim,
    });
  }

  /**
   * Passo 5: Consulta solicitação por data de pagamento
   */
  private async consultarSolicitacao(dataPagamento: string): Promise<any> {
    return await this.chamarApiCommon('DEMONSTRATIVO_PAGAMENTO', 'CONSULTAR_SOLICITACAO', {
      'data-pagamento': dataPagamento,
    });
  }

  /**
   * Passo 6: Baixa XML (DP ou DC)
   * A API retorna um linkDocumento que aponta para um ZIP no Google Cloud Storage
   */
  private async baixarXML(tipo: 'DP' | 'DC', dataPagamento: string): Promise<string | null> {
    const data = {
      tipoDocumento: 'DEMONSTRATIVO',
      tipoDemonstrativo: tipo,
      codigoPrestador: this.codigoPrestador,
      tipoRetorno: 'XML',
      dataPagamento: dataPagamento,
    };

    const response = await this.chamarApiTiss3('POST', 'demonstrativopagamento', '/contasmedicas/buscar', data);

    // A resposta contém linkDocumento com URL para baixar o ZIP
    if (response?.linkDocumento) {
      return await this.baixarArquivoDeUrl(response.linkDocumento);
    }

    return null;
  }

  /**
   * Baixa arquivo de uma URL (ZIP do Google Cloud Storage)
   * Usa a API do Playwright para evitar problemas de CORS
   */
  private async baixarArquivoDeUrl(url: string): Promise<string | null> {
    try {
      // Usa o contexto do Playwright para fazer o request
      const response = await this.page.context().request.get(url);

      if (!response.ok()) {
        logger.error(`Erro ao baixar: HTTP ${response.status()}`);
        return null;
      }

      // Retorna o conteúdo como base64
      const buffer = await response.body();
      return `data:application/zip;base64,${buffer.toString('base64')}`;
    } catch (error) {
      logger.error(`Erro ao baixar arquivo: ${error}`);
      return null;
    }
  }

  /**
   * Chama API common-rest.jsp
   */
  private async chamarApiCommon(
    application: string,
    service: string,
    data?: Record<string, any>
  ): Promise<any> {
    const url = `${this.baseUrl}/saude/service/common/rest/common-rest.jsp`;

    let body = `application=${application}&service=${service}`;
    if (data) {
      body += `&data=${encodeURIComponent(JSON.stringify(data))}`;
    }

    return await this.executarPost(url, body);
  }

  /**
   * Chama API TISS3 common-rest.jsp
   */
  private async chamarApiTiss3(
    method: 'GET' | 'POST',
    application: string,
    apiUrl: string,
    data?: Record<string, any>
  ): Promise<any> {
    const url = `${this.baseUrl}/saude/service/tiss3/common/jsp/common-rest.jsp`;

    let body = `method=${method}&application=${application}&url=${encodeURIComponent(apiUrl)}`;
    if (data) {
      body += `&data=${encodeURIComponent(JSON.stringify(data))}`;
    }

    return await this.executarPost(url, body);
  }

  /**
   * Executa POST via página do Playwright (mantém cookies/sessão)
   */
  private async executarPost(url: string, body: string): Promise<any> {
    try {
      const response = await this.page.evaluate(
        async ({ url, body }) => {
          const res = await fetch(url, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: body,
            credentials: 'include',
          });

          const contentType = res.headers.get('content-type') || '';

          if (contentType.includes('application/json')) {
            return await res.json();
          } else if (contentType.includes('text/xml') || contentType.includes('application/xml')) {
            return await res.text();
          } else {
            return await res.text();
          }
        },
        { url, body }
      );

      // Faz parse do JSON duplo (resposta vem como {"resposta": "{...escaped json...}"})
      return this.parseResponse(response);
    } catch (error) {
      logger.error(`Erro ao chamar API: ${url}`);
      logger.error(`Body: ${body}`);
      logger.error(`Erro: ${error}`);
      return null;
    }
  }

  /**
   * Parse da resposta - lida com JSON duplo (escaped)
   */
  private parseResponse(response: any): any {
    if (!response) return null;

    // Se for string, tenta fazer parse
    if (typeof response === 'string') {
      try {
        response = JSON.parse(response);
      } catch {
        return response; // Retorna como string se não for JSON válido (pode ser XML)
      }
    }

    // Se tiver propriedade "resposta" que é string, faz parse dela também
    if (response?.resposta && typeof response.resposta === 'string') {
      try {
        return JSON.parse(response.resposta);
      } catch {
        return response.resposta;
      }
    }

    return response;
  }

  /**
   * Extrai datas de pagamento do resultado de pagamentos do mês
   * As datas vêm no formato DD/MM/YYYY e precisam ser convertidas para YYYY-MM-DD
   */
  private extrairDatasPagamento(pagamentosMes: any): string[] {
    if (!pagamentosMes) return [];

    // A API retorna "pagamentos" ora como ARRAY, ora como OBJETO unico
    // (ex.: {"pagamentos":{"dataPagamento":"17/03/2026",...}}). Normaliza tudo
    // para um array de itens antes de extrair.
    const fonte = pagamentosMes.pagamentos ?? pagamentosMes.datas ?? pagamentosMes;
    let itens: any[] = [];
    if (Array.isArray(fonte)) {
      itens = fonte;
    } else if (fonte && typeof fonte === 'object') {
      itens = [fonte];
    }

    const datas = itens
      .map((p: any) =>
        typeof p === 'string' ? p : p?.dataPagamento || p?.['data-pagamento'] || p?.data
      )
      .filter((d: any): d is string => typeof d === 'string' && d.length > 0);

    // Deduplica e converte DD/MM/YYYY -> YYYY-MM-DD
    return Array.from(new Set(datas)).map((d: string) => {
      if (d.includes('/')) {
        const [dia, mes, ano] = d.split('/');
        return `${ano}-${mes}-${dia}`;
      }
      return d;
    });
  }

  /**
   * Formata data de YYYY-MM-DD para DD-MM-YYYY
   */
  private formatarDataParaUrl(data: string): string {
    const [ano, mes, dia] = data.split('-');
    return `${dia}-${mes}-${ano}`;
  }

  /**
   * Salva os XMLs na pasta downloads
   * O conteúdo vem em base64 (data:application/zip;base64,...)
   */
  private async salvarXMLs(
    xmls: Array<{ tipo: 'DP' | 'DC'; dataPagamento: string; conteudo: string }>
  ): Promise<void> {
    // Cria pasta downloads se não existir
    const downloadsPath = config.paths.downloads;
    if (!fs.existsSync(downloadsPath)) {
      fs.mkdirSync(downloadsPath, { recursive: true });
    }

    const operadora = config.convenio || 'SulAmérica';
    const { clinica, subclinica: sub } = clinicaDownloads.resolveEmpresa(this.subDir);

    for (const xml of xmls) {
      let pastaTipo: string;
      if (LEGACY_LAYOUT) {
        const hoje = new Date().toISOString().split('T')[0];
        const subPasta = path.join(downloadsPath, hoje, this.subDir);
        if (!fs.existsSync(subPasta)) fs.mkdirSync(subPasta, { recursive: true });
        pastaTipo = path.join(subPasta, pastaPorTipo(xml.tipo));
      } else if (xml.tipo === 'DP') {
        pastaTipo = clinicaDownloads.pathDemonstrativoPagamento(clinica, operadora, sub);
      } else {
        pastaTipo = clinicaDownloads.pathDemonstrativoConta(clinica, operadora, sub);
      }
      if (!fs.existsSync(pastaTipo)) {
        fs.mkdirSync(pastaTipo, { recursive: true });
      }

      // Formata data para nome do arquivo (YYYY-MM-DD -> DD-MM-YYYY)
      const dataFormatada = xml.dataPagamento.split('-').reverse().join('-');

      // Nome do arquivo: TIPO_DATA_CODIGO.zip
      const nomeArquivo = `${xml.tipo}_${dataFormatada}_${this.codigoPrestador}.zip`;
      const caminhoCompleto = path.join(pastaTipo, nomeArquivo);

      // Remove o prefixo data:application/zip;base64, e decodifica
      const base64Data = xml.conteudo.replace(/^data:[^;]+;base64,/, '');
      const buffer = Buffer.from(base64Data, 'base64');

      // Salva o arquivo ZIP (consumido pelo ExcelExporter)
      fs.writeFileSync(caminhoCompleto, buffer);
      logger.info(`  → Salvo: ${pastaPorTipo(xml.tipo)}/${nomeArquivo} (${buffer.length} bytes)`);

      // Extrai o(s) XML do ZIP e salva como .xml (preserva o encoding original).
      // Assim os XMLs permanecem mesmo apos a limpeza dos ZIPs.
      try {
        const zip = new AdmZip(buffer);
        const xmlEntries = zip.getEntries().filter((e) => /\.xml$/i.test(e.entryName));
        xmlEntries.forEach((entry, i) => {
          const suffix = xmlEntries.length > 1 ? `_${i + 1}` : '';
          const xmlName = `${xml.tipo}_${dataFormatada}_${this.codigoPrestador}${suffix}.xml`;
          fs.writeFileSync(path.join(pastaTipo, xmlName), entry.getData());
          logger.info(`  → XML extraido: ${pastaPorTipo(xml.tipo)}/${xmlName}`);
        });
      } catch (err) {
        logger.warn(`  → Falha ao extrair XML de ${nomeArquivo}: ${(err as Error).message}`);
      }
      logger.info(`  → Pasta: ${pastaTipo}`);
    }
  }
}
