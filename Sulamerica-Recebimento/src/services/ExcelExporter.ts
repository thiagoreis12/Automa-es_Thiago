import * as fs from 'fs';
import * as path from 'path';
import AdmZip from 'adm-zip';
import ExcelJS from 'exceljs';
import iconv from 'iconv-lite';
import { logger } from '../utils/logger.js';
import { config } from '../config/index.js';
import { pastaPorTipo } from './DemonstrativoService.js';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const clinicaDownloads = require(path.join(process.cwd(), '..', 'lib', 'clinicaDownloads.js'));

/**
 * Lista os ZIPs de uma pasta de empresa — hoje eles ficam em subpastas
 * "Demonstrativo Pagamento" (DP) e "Demonstrativo Contas" (DC); mantém
 * fallback pro formato antigo (ZIPs soltos direto na pasta da empresa).
 */
function listarZips(pastaCompleta: string): string[] {
  const caminhos: string[] = [];

  const soltos = fs.readdirSync(pastaCompleta).filter((f) => f.endsWith('.zip'));
  caminhos.push(...soltos.map((f) => path.join(pastaCompleta, f)));

  for (const tipo of ['DP', 'DC'] as const) {
    const subPasta = path.join(pastaCompleta, pastaPorTipo(tipo));
    if (!fs.existsSync(subPasta)) continue;
    const zips = fs.readdirSync(subPasta).filter((f) => f.endsWith('.zip'));
    caminhos.push(...zips.map((f) => path.join(subPasta, f)));
  }

  return caminhos;
}

/**
 * Registro consolidado de um recebimento (uma linha do demonstrativo).
 * (Antes vinha do DatabaseService, removido na migracao para XML+Excel local.)
 */
export interface RecebimentoSulamerica {
  registroAns: string;
  numeroDemonstrativo: string;
  dataEmissao: string;
  operadora: string;
  cnpjOperadora: string;
  cnpjPrestador: string;
  codigoPrestador: string;
  cnes: string;
  dataProtocolo: string;
  numeroProtocolo: string;
  numeroLote: string;
  situacaoProtocolo: string;
  situacaoGuia: string;
  guiaPrestador: string;
  guiaOperadora: string;
  numeroCarteira: string;
  dataFaturamento: string;
  dataPagamento: string;
  codigoGlosa: string;
  descricaoGlosa: string;
  senha: string;
  valorInformado: number;
  valorProcessado: number;
  valorLiberado: number;
  valorGlosa: number;
  valorInformadoProtocolo: number;
  valorProcessadoProtocolo: number;
  valorLiberadoProtocolo: number;
  valorGlosaProtocolo: number;
}

// Mapeamento de códigos de situação para descrições
const SITUACAO_MAP: Record<string, string> = {
  '1': 'Recebido',
  '2': 'Em análise',
  '3': 'Liberado para pagamento',
  '4': 'Encerrado sem pagamento',
  '5': 'Analisado e aguardando liberação para o pagamento',
  '6': 'Pagamento efetuado',
  '7': 'Não localizado',
  '8': 'Aguardando informação complementar',
};

function traduzirSituacao(codigo: string): string {
  return SITUACAO_MAP[codigo] || codigo;
}

interface GuiaLote {
  numeroGuiaPrestador: string;
  numeroGuiaOperadora: string;
  senha: string;
  tipoPagamento: string;
  numeroCarteira: string;
  dataInicioFat: string;
  situacaoGuia: string;
  codigoGlosa: string;
  descricaoGlosa: string;
  valorInformadoGuia: number;
  valorProcessadoGuia: number;
  valorLiberadoGuia: number;
  valorGlosaGuia: number;
}

interface Protocolo {
  dataProtocolo: string;
  numeroProtocolo: string;
  numeroLote: string;
  situacaoProtocolo: string;
  valorInformado: number;
  valorProcessado: number;
  valorLiberado: number;
  valorGlosa: number;
  guias: GuiaLote[];
}

interface PagamentoPorData {
  dataPagamento: string;
  formaPagamento: string;
  banco: string;
  agencia: string;
  conta: string;
  protocolos: Protocolo[];
  totalInformado: number;
  totalProcessado: number;
  totalLiberado: number;
  totalGlosa: number;
}

interface DemonstrativoData {
  tipo: 'DP' | 'DC';
  arquivo: string;
  registroANS: string;
  numeroDemonstrativo: string;
  nomeOperadora: string;
  cnpj: string;
  dataEmissao: string;
  codigoPrestador: string;
  cnes: string;
  pagamentos: PagamentoPorData[];
  valorInformadoBruto: number;
  valorProcessadoBruto: number;
  valorLiberadoBruto: number;
  valorGlosaBruto: number;
}

export class ExcelExporter {
  private downloadsPath: string;

  constructor() {
    this.downloadsPath = config.paths.downloads;
  }

  private cnpjPrestador: string = '';

  /**
   * Define o CNPJ do prestador para usar no Excel e banco
   */
  public setCnpjPrestador(cnpj: string): void {
    this.cnpjPrestador = cnpj;
  }

  /** Pastas absolutas Conta + Pagamento (layout Arquivos_Dowloads_Clínicas). */
  public getPastasDemonstrativo(clinicaFolder: string): string[] {
    const { clinica, subclinica: sub } = clinicaDownloads.resolveEmpresa(clinicaFolder);
    const op = config.convenio || 'SulAmérica';
    return [
      clinicaDownloads.pathDemonstrativoConta(clinica, op, sub),
      clinicaDownloads.pathDemonstrativoPagamento(clinica, op, sub),
    ];
  }

  /**
   * Processa todos os ZIPs de uma pasta e gera o Excel.
   *
   * @param pasta        caminho relativo a downloads/ (pode ser aninhado,
   *                     ex.: "2026-07-16/nome-da-empresa").
   * @param nomeArquivo  nome-base do Excel (SEM extensao). Se omitido, usa
   *                     "demonstrativos_{pasta}". Necessario quando `pasta`
   *                     tem "/" (senao viraria caminho invalido no filename).
   */
  public async processarPasta(pasta: string, nomeArquivo?: string): Promise<string> {
    const legacy = Boolean(process.env.DOWNLOADS_DIR?.trim());
    const pastasAbs = legacy ? [path.join(this.downloadsPath, pasta)] : this.getPastasDemonstrativo(pasta);
    const existentes = pastasAbs.filter((p) => fs.existsSync(p));
    if (existentes.length === 0) {
      throw new Error(`Pasta(s) não encontrada(s): ${pastasAbs.join(' | ')}`);
    }

    logger.info(`Processando: ${existentes.join(' | ')}`);

    const caminhosZip = legacy
      ? listarZips(existentes[0])
      : existentes.flatMap((p) => listarZips(p));
    logger.info(`Encontrados ${caminhosZip.length} arquivo(s) ZIP`);

    const todosOsDados: DemonstrativoData[] = [];

    for (const caminhoZip of caminhosZip) {
      const arquivo = path.basename(caminhoZip);
      const tipo = arquivo.startsWith('DP_') ? 'DP' : 'DC';

      logger.info(`  → Extraindo: ${arquivo}`);
      const dados = await this.extrairEParsearZip(caminhoZip, tipo as 'DP' | 'DC');
      todosOsDados.push(...dados);
    }

    logger.info(`Total de demonstrativos: ${todosOsDados.length}`);

    // Debug: conta total de guias
    let totalGuias = 0;
    for (const d of todosOsDados) {
      for (const pag of d.pagamentos) {
        for (const prot of pag.protocolos) {
          totalGuias += prot.guias.length;
        }
      }
    }
    logger.info(`Total de guias extraídas: ${totalGuias}`);

    const nomeExcel = `${nomeArquivo || `demonstrativos_${pasta}`}.xlsx`;
    const caminhoExcel = path.join(existentes[0], nomeExcel);

    await this.gerarExcel(todosOsDados, caminhoExcel);

    logger.info(`Excel gerado: ${caminhoExcel}`);
    return caminhoExcel;
  }

  /**
   * Processa pasta e retorna dados para inserção no banco
   */
  public async processarParaBanco(pasta: string): Promise<RecebimentoSulamerica[]> {
    const pastaCompleta = path.join(this.downloadsPath, pasta);

    if (!fs.existsSync(pastaCompleta)) {
      throw new Error(`Pasta não encontrada: ${pastaCompleta}`);
    }

    logger.info(`Processando pasta para banco: ${pastaCompleta}`);

    const caminhosZip = listarZips(pastaCompleta);
    logger.info(`Encontrados ${caminhosZip.length} arquivo(s) ZIP`);

    const todosOsDados: DemonstrativoData[] = [];

    for (const caminhoZip of caminhosZip) {
      const arquivo = path.basename(caminhoZip);
      const tipo = arquivo.startsWith('DP_') ? 'DP' : 'DC';

      logger.info(`  → Extraindo: ${arquivo}`);
      const dados = await this.extrairEParsearZip(caminhoZip, tipo as 'DP' | 'DC');
      todosOsDados.push(...dados);
    }

    // Separa DC e DP
    const dadosDC = todosOsDados.filter(d => d.tipo === 'DC');
    const dadosDP = todosOsDados.filter(d => d.tipo === 'DP');

    // Cria índice de data de pagamento do DP
    const dataPagamentoDP = this.criarIndicePagamentosDP(dadosDP);

    // Converte para formato do banco
    const registros: RecebimentoSulamerica[] = [];

    for (const d of dadosDC) {
      for (const pag of d.pagamentos) {
        for (const prot of pag.protocolos) {
          for (const guia of prot.guias) {
            const chave = `${prot.numeroLote}_${guia.numeroGuiaPrestador}`;
            const dataPagamento = dataPagamentoDP.get(chave) || '';

            registros.push({
              registroAns: d.registroANS,
              numeroDemonstrativo: d.numeroDemonstrativo,
              dataEmissao: d.dataEmissao,
              operadora: d.nomeOperadora,
              cnpjOperadora: d.cnpj,
              cnpjPrestador: this.cnpjPrestador,
              codigoPrestador: d.codigoPrestador,
              cnes: d.cnes,
              dataProtocolo: prot.dataProtocolo,
              numeroProtocolo: prot.numeroProtocolo,
              numeroLote: prot.numeroLote,
              situacaoProtocolo: prot.situacaoProtocolo,
              situacaoGuia: guia.situacaoGuia,
              guiaPrestador: guia.numeroGuiaPrestador,
              guiaOperadora: guia.numeroGuiaOperadora,
              numeroCarteira: guia.numeroCarteira,
              dataFaturamento: guia.dataInicioFat,
              dataPagamento,
              codigoGlosa: guia.codigoGlosa,
              descricaoGlosa: guia.descricaoGlosa,
              senha: guia.senha,
              valorInformado: guia.valorInformadoGuia,
              valorProcessado: guia.valorProcessadoGuia,
              valorLiberado: guia.valorLiberadoGuia,
              valorGlosa: guia.valorGlosaGuia,
              valorInformadoProtocolo: prot.valorInformado,
              valorProcessadoProtocolo: prot.valorProcessado,
              valorLiberadoProtocolo: prot.valorLiberado,
              valorGlosaProtocolo: prot.valorGlosa,
            });
          }
        }
      }
    }

    logger.info(`Total de registros para banco: ${registros.length}`);
    return registros;
  }

  /**
   * Extrai XMLs do ZIP e parseia cada um
   */
  private async extrairEParsearZip(caminhoZip: string, tipo: 'DP' | 'DC'): Promise<DemonstrativoData[]> {
    const zip = new AdmZip(caminhoZip);
    const entries = zip.getEntries();
    const dados: DemonstrativoData[] = [];

    for (const entry of entries) {
      if (entry.entryName.endsWith('.XML') || entry.entryName.endsWith('.xml')) {
        const buffer = entry.getData();

        // Detecta encoding do XML (geralmente ISO-8859-1 para TISS brasileiro)
        const xmlContent = this.decodeXmlBuffer(buffer);
        const parsed = this.parsearXML(xmlContent, tipo, entry.entryName);
        dados.push(...parsed);
      }
    }

    return dados;
  }

  /**
   * Decodifica buffer do XML detectando o encoding correto
   */
  private decodeXmlBuffer(buffer: Buffer): string {
    // Primeiro lê como ASCII para pegar a declaração XML
    const header = buffer.slice(0, 200).toString('ascii');
    const encodingMatch = header.match(/encoding=["']([^"']+)["']/i);

    let encoding = 'utf-8';
    if (encodingMatch) {
      encoding = encodingMatch[1].toLowerCase();
    }

    // Mapeia encodings comuns
    if (encoding === 'iso-8859-1' || encoding === 'latin1' || encoding === 'latin-1') {
      return iconv.decode(buffer, 'iso-8859-1');
    }

    // Default UTF-8
    return buffer.toString('utf-8');
  }

  /**
   * Parseia o XML do demonstrativo TISS
   * DC pode ter múltiplos demonstrativos (um por operadora), DP geralmente só um
   */
  private parsearXML(xml: string, tipo: 'DP' | 'DC', arquivo: string): DemonstrativoData[] {
    try {
      // Remove namespace para facilitar o parse
      const xmlLimpo = xml.replace(/xmlns[^=]*="[^"]*"/g, '').replace(/ans:/g, '');

      if (tipo === 'DC') {
        return this.parsearMultiplosDemonstrativosDC(xmlLimpo, arquivo);
      } else {
        return this.parsearDemonstrativoDP(xmlLimpo, arquivo);
      }
    } catch (error) {
      logger.error(`Erro ao parsear XML ${arquivo}: ${error}`);
      return [];
    }
  }

  /**
   * Parseia múltiplos demonstrativos do DC (um por operadora)
   */
  private parsearMultiplosDemonstrativosDC(xml: string, arquivo: string): DemonstrativoData[] {
    const dados: DemonstrativoData[] = [];
    const regexDemo = /<demonstrativoAnaliseConta>([\s\S]*?)<\/demonstrativoAnaliseConta>/gi;
    let match;

    while ((match = regexDemo.exec(xml)) !== null) {
      const bloco = match[1];

      const data: DemonstrativoData = {
        tipo: 'DC',
        arquivo,
        registroANS: this.extrairValor(bloco, 'cabecalhoDemonstrativo', 'registroANS'),
        numeroDemonstrativo: this.extrairValor(bloco, 'cabecalhoDemonstrativo', 'numeroDemonstrativo'),
        nomeOperadora: this.extrairValor(bloco, 'cabecalhoDemonstrativo', 'nomeOperadora'),
        cnpj: this.extrairValor(bloco, 'cabecalhoDemonstrativo', 'numeroCNPJ'),
        dataEmissao: this.extrairValor(bloco, 'cabecalhoDemonstrativo', 'dataEmissao'),
        codigoPrestador: this.extrairValorAny(bloco, ['dadosPrestador', 'dadosContratado'], 'codigoPrestadorNaOperadora'),
        cnes: this.extrairTag(bloco, 'CNES'),
        pagamentos: this.extrairPagamentosDC(bloco),
        valorInformadoBruto: parseFloat(this.extrairTag(bloco, 'valorInformadoGeral') || '0'),
        valorProcessadoBruto: parseFloat(this.extrairTag(bloco, 'valorProcessadoGeral') || '0'),
        valorLiberadoBruto: parseFloat(this.extrairTag(bloco, 'valorLiberadoGeral') || '0'),
        valorGlosaBruto: parseFloat(this.extrairTag(bloco, 'valorGlosaGeral') || '0'),
      };

      dados.push(data);
    }

    return dados;
  }

  /**
   * Parseia demonstrativo DP
   */
  private parsearDemonstrativoDP(xml: string, arquivo: string): DemonstrativoData[] {
    const data: DemonstrativoData = {
      tipo: 'DP',
      arquivo,
      registroANS: this.extrairValor(xml, 'cabecalhoDemonstrativo', 'registroANS'),
      numeroDemonstrativo: this.extrairValor(xml, 'cabecalhoDemonstrativo', 'numeroDemonstrativo'),
      nomeOperadora: this.extrairValor(xml, 'cabecalhoDemonstrativo', 'nomeOperadora'),
      cnpj: this.extrairValor(xml, 'cabecalhoDemonstrativo', 'numeroCNPJ'),
      dataEmissao: this.extrairValor(xml, 'cabecalhoDemonstrativo', 'dataEmissao'),
      codigoPrestador: this.extrairValorAny(xml, ['dadosPrestador', 'dadosContratado'], 'codigoPrestadorNaOperadora'),
      cnes: this.extrairTag(xml, 'CNES'),
      pagamentos: this.extrairPagamentosDP(xml),
      valorInformadoBruto: parseFloat(this.extrairTag(xml, 'valorInformadoBruto') || '0'),
      valorProcessadoBruto: parseFloat(this.extrairTag(xml, 'valorProcessadoBruto') || '0'),
      valorLiberadoBruto: parseFloat(this.extrairTag(xml, 'valorLiberadoBruto') || '0'),
      valorGlosaBruto: parseFloat(this.extrairTag(xml, 'valorGlosaBruto') || '0'),
    };

    return [data];
  }

  /**
   * Extrai valor de uma tag dentro de múltiplos contextos possíveis
   */
  private extrairValorAny(xml: string, contextos: string[], tag: string): string {
    for (const contexto of contextos) {
      const valor = this.extrairValor(xml, contexto, tag);
      if (valor) return valor;
    }
    return '';
  }

  /**
   * Extrai valor de uma tag dentro de um contexto
   */
  private extrairValor(xml: string, contexto: string, tag: string): string {
    const regexContexto = new RegExp(`<${contexto}[^>]*>([\\s\\S]*?)</${contexto}>`, 'i');
    const matchContexto = xml.match(regexContexto);
    if (matchContexto) {
      return this.extrairTag(matchContexto[1], tag);
    }
    return '';
  }

  /**
   * Extrai valor de uma tag simples
   */
  private extrairTag(xml: string, tag: string): string {
    const regex = new RegExp(`<${tag}>([^<]*)</${tag}>`, 'i');
    const match = xml.match(regex);
    return match ? match[1].trim() : '';
  }

  /**
   * Extrai pagamentos do DP (Demonstrativo de Pagamento)
   */
  private extrairPagamentosDP(xml: string): PagamentoPorData[] {
    const pagamentos: PagamentoPorData[] = [];
    const regexPagamento = /<pagamentosPorData>([\s\S]*?)<\/pagamentosPorData>/gi;
    let matchPagamento;

    while ((matchPagamento = regexPagamento.exec(xml)) !== null) {
      const bloco = matchPagamento[1];

      // dadosPagamento contém as informações de pagamento
      const pagamento: PagamentoPorData = {
        dataPagamento: this.extrairValor(bloco, 'dadosPagamento', 'dataPagamento'),
        formaPagamento: this.extrairValor(bloco, 'dadosPagamento', 'formaPagamento'),
        banco: this.extrairValor(bloco, 'dadosPagamento', 'banco'),
        agencia: this.extrairValor(bloco, 'dadosPagamento', 'agencia'),
        conta: this.extrairValor(bloco, 'dadosPagamento', 'nrContaCheque'),
        protocolos: this.extrairProtocolosDP(bloco),
        totalInformado: parseFloat(this.extrairTag(bloco, 'totalInformadoPorData') || '0'),
        totalProcessado: parseFloat(this.extrairTag(bloco, 'totalProcessadoPorData') || '0'),
        totalLiberado: parseFloat(this.extrairTag(bloco, 'totaLiberadoPorData') || '0'),
        totalGlosa: parseFloat(this.extrairTag(bloco, 'totalGlosaPorData') || '0'),
      };

      pagamentos.push(pagamento);
    }

    return pagamentos;
  }

  /**
   * Extrai pagamentos do DC (Demonstrativo de Análise de Conta)
   * DC não tem dados de pagamento bancário, apenas protocolos e guias
   */
  private extrairPagamentosDC(xml: string): PagamentoPorData[] {
    // DC usa dadosConta → dadosProtocolo → relacaoGuias
    // Não tem dados de pagamento bancário, criamos um "pagamento virtual" para manter a estrutura
    const protocolos = this.extrairProtocolosDC(xml);

    if (protocolos.length === 0) {
      return [];
    }

    // Retorna como um único "pagamento" sem dados bancários
    return [{
      dataPagamento: '',
      formaPagamento: '',
      banco: '',
      agencia: '',
      conta: '',
      protocolos,
      totalInformado: 0,
      totalProcessado: 0,
      totalLiberado: 0,
      totalGlosa: 0,
    }];
  }

  /**
   * Extrai protocolos do DP (usa relacaoProtocolos e guiasDoLote)
   */
  private extrairProtocolosDP(xml: string): Protocolo[] {
    const protocolos: Protocolo[] = [];
    const regexProtocolo = /<relacaoProtocolos>([\s\S]*?)<\/relacaoProtocolos>/gi;
    let matchProtocolo;

    while ((matchProtocolo = regexProtocolo.exec(xml)) !== null) {
      const bloco = matchProtocolo[1];

      const protocolo: Protocolo = {
        dataProtocolo: this.extrairTag(bloco, 'dataProtocolo'),
        numeroProtocolo: this.extrairTag(bloco, 'numeroProtocolo'),
        numeroLote: this.extrairTag(bloco, 'numeroLote'),
        situacaoProtocolo: '',
        valorInformado: parseFloat(this.extrairTag(bloco, 'valorInformado') || '0'),
        valorProcessado: parseFloat(this.extrairTag(bloco, 'valorProcessado') || '0'),
        valorLiberado: parseFloat(this.extrairTag(bloco, 'valorLiberado') || '0'),
        valorGlosa: parseFloat(this.extrairTag(bloco, 'valorGlosa') || '0'),
        guias: this.extrairGuiasDP(bloco),
      };

      protocolos.push(protocolo);
    }

    return protocolos;
  }

  /**
   * Extrai protocolos do DC (usa dadosProtocolo e relacaoGuias)
   */
  private extrairProtocolosDC(xml: string): Protocolo[] {
    const protocolos: Protocolo[] = [];
    const regexProtocolo = /<dadosProtocolo>([\s\S]*?)<\/dadosProtocolo>/gi;
    let matchProtocolo;

    while ((matchProtocolo = regexProtocolo.exec(xml)) !== null) {
      const bloco = matchProtocolo[1];

      const protocolo: Protocolo = {
        dataProtocolo: this.extrairTag(bloco, 'dataProtocolo'),
        numeroProtocolo: this.extrairTag(bloco, 'numeroProtocolo'),
        numeroLote: this.extrairTag(bloco, 'numeroLotePrestador'),
        situacaoProtocolo: this.extrairTag(bloco, 'situacaoProtocolo'),
        valorInformado: parseFloat(this.extrairTag(bloco, 'valorInformadoProtocolo') || '0'),
        valorProcessado: parseFloat(this.extrairTag(bloco, 'valorProcessadoProtocolo') || '0'),
        valorLiberado: parseFloat(this.extrairTag(bloco, 'valorLiberadoProtocolo') || '0'),
        valorGlosa: parseFloat(this.extrairTag(bloco, 'valorGlosaProtocolo') || '0'),
        guias: this.extrairGuiasDC(bloco),
      };

      protocolos.push(protocolo);
    }

    return protocolos;
  }

  /**
   * Extrai guias do DP (usa guiasDoLote)
   */
  private extrairGuiasDP(xml: string): GuiaLote[] {
    const guias: GuiaLote[] = [];
    const regexGuia = /<guiasDoLote>([\s\S]*?)<\/guiasDoLote>/gi;
    let matchGuia;

    while ((matchGuia = regexGuia.exec(xml)) !== null) {
      const bloco = matchGuia[1];

      const guia: GuiaLote = {
        numeroGuiaPrestador: this.extrairTag(bloco, 'numeroGuiaPrestador'),
        numeroGuiaOperadora: this.extrairTag(bloco, 'numeroGuiaOperadora'),
        senha: this.extrairTag(bloco, 'senha'),
        tipoPagamento: this.extrairTag(bloco, 'tipoPagamento'),
        numeroCarteira: this.extrairTag(bloco, 'numeroCarteira'),
        dataInicioFat: this.extrairTag(bloco, 'dataInicioFat'),
        situacaoGuia: this.extrairTag(bloco, 'situacaoGuia'),
        codigoGlosa: this.extrairValor(bloco, 'motivoGlosaGuia', 'codigoGlosa'),
        descricaoGlosa: this.extrairValor(bloco, 'motivoGlosaGuia', 'descricaoGlosa'),
        valorInformadoGuia: parseFloat(this.extrairTag(bloco, 'valorInformadoGuia') || '0'),
        valorProcessadoGuia: parseFloat(this.extrairTag(bloco, 'valorProcessadoGuia') || '0'),
        valorLiberadoGuia: parseFloat(this.extrairTag(bloco, 'valorLiberadoGuia') || '0'),
        valorGlosaGuia: parseFloat(this.extrairTag(bloco, 'valorGlosaGuia') || '0'),
      };

      guias.push(guia);
    }

    return guias;
  }

  /**
   * Extrai guias do DC (usa relacaoGuias)
   */
  private extrairGuiasDC(xml: string): GuiaLote[] {
    const guias: GuiaLote[] = [];
    const regexGuia = /<relacaoGuias[^>]*>([\s\S]*?)<\/relacaoGuias>/gi;
    let matchGuia;

    while ((matchGuia = regexGuia.exec(xml)) !== null) {
      const bloco = matchGuia[1];

      const guia: GuiaLote = {
        numeroGuiaPrestador: this.extrairTag(bloco, 'numeroGuiaPrestador'),
        numeroGuiaOperadora: this.extrairTag(bloco, 'numeroGuiaOperadora'),
        senha: this.extrairTag(bloco, 'senha'),
        tipoPagamento: this.extrairTag(bloco, 'tipoPagamento'),
        numeroCarteira: this.extrairTag(bloco, 'numeroCarteira'),
        dataInicioFat: this.extrairTag(bloco, 'dataInicioFat'),
        situacaoGuia: this.extrairTag(bloco, 'situacaoGuia'),
        codigoGlosa: this.extrairValor(bloco, 'motivoGlosaGuia', 'codigoGlosa'),
        descricaoGlosa: this.extrairValor(bloco, 'motivoGlosaGuia', 'descricaoGlosa'),
        valorInformadoGuia: parseFloat(this.extrairTag(bloco, 'valorInformadoGuia') || '0'),
        valorProcessadoGuia: parseFloat(this.extrairTag(bloco, 'valorProcessadoGuia') || '0'),
        valorLiberadoGuia: parseFloat(this.extrairTag(bloco, 'valorLiberadoGuia') || '0'),
        valorGlosaGuia: parseFloat(this.extrairTag(bloco, 'valorGlosaGuia') || '0'),
      };

      guias.push(guia);
    }

    return guias;
  }

  /**
   * Gera o arquivo Excel com todos os dados em uma única aba
   * DC = dados principais, DP = complemento com dados de pagamento
   */
  private async gerarExcel(dados: DemonstrativoData[], caminho: string): Promise<void> {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'SulAmérica RPA';
    workbook.created = new Date();

    // Separa DC e DP
    const dadosDC = dados.filter(d => d.tipo === 'DC');
    const dadosDP = dados.filter(d => d.tipo === 'DP');

    // Cria índice de pagamentos do DP por lote+guia
    const pagamentosDP = this.criarIndicePagamentosDP(dadosDP);

    // Cria aba única mesclando DC com dados de pagamento do DP
    await this.criarAbaMesclada(workbook, dadosDC, pagamentosDP);

    await workbook.xlsx.writeFile(caminho);
  }

  /**
   * Cria índice de data de pagamento do DP indexado por lote+guia
   * Do DP só pegamos a Data Pagamento
   */
  private criarIndicePagamentosDP(dadosDP: DemonstrativoData[]): Map<string, string> {
    const indice = new Map<string, string>();

    for (const d of dadosDP) {
      for (const pag of d.pagamentos) {
        for (const prot of pag.protocolos) {
          for (const guia of prot.guias) {
            // Chave: lote + guia prestador
            const chave = `${prot.numeroLote}_${guia.numeroGuiaPrestador}`;
            indice.set(chave, pag.dataPagamento);
          }
        }
      }
    }

    return indice;
  }

  /**
   * Cria aba mesclando DC (dados principais) com Data Pagamento do DP
   */
  private async criarAbaMesclada(
    workbook: ExcelJS.Workbook,
    dadosDC: DemonstrativoData[],
    dataPagamentoDP: Map<string, string>
  ): Promise<void> {
    const sheet = workbook.addWorksheet('Demonstrativos');

    sheet.columns = [
      { header: 'Registro ANS', key: 'registroANS', width: 12 },
      { header: 'Nº Demonstrativo', key: 'numeroDemonstrativo', width: 18 },
      { header: 'Data Emissão', key: 'dataEmissao', width: 12 },
      { header: 'Operadora', key: 'nomeOperadora', width: 35 },
      { header: 'CNPJ Operadora', key: 'cnpj', width: 16 },
      { header: 'CNPJ Prestador', key: 'cnpjPrestador', width: 16 },
      { header: 'Cód. Prestador', key: 'codigoPrestador', width: 14 },
      { header: 'CNES', key: 'cnes', width: 10 },
      { header: 'Data Protocolo', key: 'dataProtocolo', width: 14 },
      { header: 'Nº Protocolo', key: 'numeroProtocolo', width: 14 },
      { header: 'Nº Lote', key: 'numeroLote', width: 14 },
      { header: 'Situação Protocolo', key: 'situacaoProtocolo', width: 16 },
      { header: 'Guia Prestador', key: 'numeroGuiaPrestador', width: 14 },
      { header: 'Guia Operadora', key: 'numeroGuiaOperadora', width: 14 },
      { header: 'Nº Carteira', key: 'numeroCarteira', width: 22 },
      { header: 'Data Início Fat', key: 'dataInicioFat', width: 14 },
      { header: 'Situação Guia', key: 'situacaoGuia', width: 12 },
      { header: 'Cód. Glosa', key: 'codigoGlosa', width: 10 },
      { header: 'Descrição Glosa', key: 'descricaoGlosa', width: 35 },
      { header: 'Senha', key: 'senha', width: 12 },
      { header: 'Vlr Informado', key: 'valorInformadoGuia', width: 14 },
      { header: 'Vlr Processado', key: 'valorProcessadoGuia', width: 14 },
      { header: 'Vlr Liberado', key: 'valorLiberadoGuia', width: 14 },
      { header: 'Vlr Glosa', key: 'valorGlosaGuia', width: 12 },
      { header: 'Data Pagamento', key: 'dataPagamento', width: 14 },
      { header: 'Vlr Informado Protocolo', key: 'valorInformadoTotal', width: 18 },
      { header: 'Vlr Processado Protocolo', key: 'valorProcessadoTotal', width: 18 },
      { header: 'Vlr Liberado Protocolo', key: 'valorLiberadoTotal', width: 18 },
      { header: 'Vlr Glosa Protocolo', key: 'valorGlosaTotal', width: 16 },
    ];

    // Estilo do cabeçalho
    sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFF' } };
    sheet.getRow(1).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: '4472C4' },
    };
    sheet.getRow(1).alignment = { horizontal: 'center' };

    // Dados - uma linha para cada guia do DC, com Data Pagamento do DP
    for (const d of dadosDC) {
      for (const pag of d.pagamentos) {
        for (const prot of pag.protocolos) {
          for (const guia of prot.guias) {
            // Busca data de pagamento do DP usando lote + guia prestador
            const chave = `${prot.numeroLote}_${guia.numeroGuiaPrestador}`;
            const dataPagamento = dataPagamentoDP.get(chave) || '';

            sheet.addRow({
              registroANS: d.registroANS,
              numeroDemonstrativo: d.numeroDemonstrativo,
              dataEmissao: d.dataEmissao,
              nomeOperadora: d.nomeOperadora,
              cnpj: d.cnpj,
              cnpjPrestador: this.cnpjPrestador,
              codigoPrestador: d.codigoPrestador,
              cnes: d.cnes,
              dataProtocolo: prot.dataProtocolo,
              numeroProtocolo: prot.numeroProtocolo,
              numeroLote: prot.numeroLote,
              situacaoProtocolo: traduzirSituacao(prot.situacaoProtocolo),
              numeroGuiaPrestador: guia.numeroGuiaPrestador,
              numeroGuiaOperadora: guia.numeroGuiaOperadora,
              numeroCarteira: guia.numeroCarteira,
              dataInicioFat: guia.dataInicioFat,
              situacaoGuia: traduzirSituacao(guia.situacaoGuia),
              codigoGlosa: guia.codigoGlosa,
              descricaoGlosa: guia.descricaoGlosa,
              senha: guia.senha,
              valorInformadoGuia: guia.valorInformadoGuia,
              valorProcessadoGuia: guia.valorProcessadoGuia,
              valorLiberadoGuia: guia.valorLiberadoGuia,
              valorGlosaGuia: guia.valorGlosaGuia,
              dataPagamento,
              valorInformadoTotal: prot.valorInformado,
              valorProcessadoTotal: prot.valorProcessado,
              valorLiberadoTotal: prot.valorLiberado,
              valorGlosaTotal: prot.valorGlosa,
            });
          }
        }
      }
    }

    // Formato de moeda nas colunas de valor (U, V, W, X = guia, Z, AA, AB, AC = protocolo)
    ['U', 'V', 'W', 'X', 'Z', 'AA', 'AB', 'AC'].forEach(col => {
      sheet.getColumn(col).numFmt = '#,##0.00';
    });

    // Filtro automático
    const ultimaColuna = 'AC';
    sheet.autoFilter = {
      from: 'A1',
      to: `${ultimaColuna}${sheet.rowCount}`,
    };

    // Congela a primeira linha
    sheet.views = [{ state: 'frozen', ySplit: 1 }];
  }

  /**
   * Cria aba de resumo
   */
  private async criarAbaResumo(workbook: ExcelJS.Workbook, dados: DemonstrativoData[]): Promise<void> {
    const sheet = workbook.addWorksheet('Resumo');

    // Cabeçalhos
    sheet.columns = [
      { header: 'Tipo', key: 'tipo', width: 8 },
      { header: 'Arquivo', key: 'arquivo', width: 40 },
      { header: 'Nº Demonstrativo', key: 'numeroDemonstrativo', width: 20 },
      { header: 'Data Emissão', key: 'dataEmissao', width: 15 },
      { header: 'Operadora', key: 'nomeOperadora', width: 40 },
      { header: 'CNPJ', key: 'cnpj', width: 18 },
      { header: 'Cód. Prestador', key: 'codigoPrestador', width: 15 },
      { header: 'CNES', key: 'cnes', width: 12 },
      { header: 'Vlr Informado', key: 'valorInformadoBruto', width: 15 },
      { header: 'Vlr Processado', key: 'valorProcessadoBruto', width: 15 },
      { header: 'Vlr Liberado', key: 'valorLiberadoBruto', width: 15 },
      { header: 'Vlr Glosa', key: 'valorGlosaBruto', width: 15 },
    ];

    // Estilo do cabeçalho
    sheet.getRow(1).font = { bold: true };
    sheet.getRow(1).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: '4472C4' },
    };
    sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFF' } };

    // Dados
    for (const d of dados) {
      sheet.addRow({
        tipo: d.tipo,
        arquivo: d.arquivo,
        numeroDemonstrativo: d.numeroDemonstrativo,
        dataEmissao: d.dataEmissao,
        nomeOperadora: d.nomeOperadora,
        cnpj: d.cnpj,
        codigoPrestador: d.codigoPrestador,
        cnes: d.cnes,
        valorInformadoBruto: d.valorInformadoBruto,
        valorProcessadoBruto: d.valorProcessadoBruto,
        valorLiberadoBruto: d.valorLiberadoBruto,
        valorGlosaBruto: d.valorGlosaBruto,
      });
    }

    // Formato de moeda
    ['I', 'J', 'K', 'L'].forEach(col => {
      sheet.getColumn(col).numFmt = '#,##0.00';
    });
  }

  /**
   * Cria aba de protocolos
   */
  private async criarAbaProtocolos(workbook: ExcelJS.Workbook, dados: DemonstrativoData[]): Promise<void> {
    const sheet = workbook.addWorksheet('Protocolos');

    sheet.columns = [
      { header: 'Tipo', key: 'tipo', width: 8 },
      { header: 'Data Pagamento', key: 'dataPagamento', width: 15 },
      { header: 'Banco', key: 'banco', width: 8 },
      { header: 'Agência', key: 'agencia', width: 10 },
      { header: 'Conta', key: 'conta', width: 15 },
      { header: 'Data Protocolo', key: 'dataProtocolo', width: 15 },
      { header: 'Nº Protocolo', key: 'numeroProtocolo', width: 15 },
      { header: 'Nº Lote', key: 'numeroLote', width: 15 },
      { header: 'Vlr Informado', key: 'valorInformado', width: 15 },
      { header: 'Vlr Processado', key: 'valorProcessado', width: 15 },
      { header: 'Vlr Liberado', key: 'valorLiberado', width: 15 },
      { header: 'Vlr Glosa', key: 'valorGlosa', width: 15 },
    ];

    // Estilo do cabeçalho
    sheet.getRow(1).font = { bold: true };
    sheet.getRow(1).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: '4472C4' },
    };
    sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFF' } };

    // Dados
    for (const d of dados) {
      for (const pag of d.pagamentos) {
        for (const prot of pag.protocolos) {
          sheet.addRow({
            tipo: d.tipo,
            dataPagamento: pag.dataPagamento,
            banco: pag.banco,
            agencia: pag.agencia,
            conta: pag.conta,
            dataProtocolo: prot.dataProtocolo,
            numeroProtocolo: prot.numeroProtocolo,
            numeroLote: prot.numeroLote,
            valorInformado: prot.valorInformado,
            valorProcessado: prot.valorProcessado,
            valorLiberado: prot.valorLiberado,
            valorGlosa: prot.valorGlosa,
          });
        }
      }
    }

    // Formato de moeda
    ['I', 'J', 'K', 'L'].forEach(col => {
      sheet.getColumn(col).numFmt = '#,##0.00';
    });
  }

  /**
   * Cria aba de guias (detalhes)
   */
  private async criarAbaGuias(workbook: ExcelJS.Workbook, dados: DemonstrativoData[]): Promise<void> {
    const sheet = workbook.addWorksheet('Guias');

    sheet.columns = [
      { header: 'Tipo', key: 'tipo', width: 8 },
      { header: 'Data Pagamento', key: 'dataPagamento', width: 15 },
      { header: 'Data Protocolo', key: 'dataProtocolo', width: 15 },
      { header: 'Nº Protocolo', key: 'numeroProtocolo', width: 15 },
      { header: 'Nº Lote', key: 'numeroLote', width: 15 },
      { header: 'Guia Prestador', key: 'numeroGuiaPrestador', width: 18 },
      { header: 'Guia Operadora', key: 'numeroGuiaOperadora', width: 18 },
      { header: 'Senha', key: 'senha', width: 15 },
      { header: 'Tipo Pgto', key: 'tipoPagamento', width: 10 },
      { header: 'Vlr Processado', key: 'valorProcessadoGuia', width: 15 },
      { header: 'Vlr Liberado', key: 'valorLiberadoGuia', width: 15 },
      { header: 'Vlr Glosa', key: 'valorGlosaGuia', width: 15 },
    ];

    // Estilo do cabeçalho
    sheet.getRow(1).font = { bold: true };
    sheet.getRow(1).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: '4472C4' },
    };
    sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFF' } };

    // Dados
    for (const d of dados) {
      for (const pag of d.pagamentos) {
        for (const prot of pag.protocolos) {
          for (const guia of prot.guias) {
            sheet.addRow({
              tipo: d.tipo,
              dataPagamento: pag.dataPagamento,
              dataProtocolo: prot.dataProtocolo,
              numeroProtocolo: prot.numeroProtocolo,
              numeroLote: prot.numeroLote,
              numeroGuiaPrestador: guia.numeroGuiaPrestador,
              numeroGuiaOperadora: guia.numeroGuiaOperadora,
              senha: guia.senha,
              tipoPagamento: guia.tipoPagamento,
              valorProcessadoGuia: guia.valorProcessadoGuia,
              valorLiberadoGuia: guia.valorLiberadoGuia,
              valorGlosaGuia: guia.valorGlosaGuia,
            });
          }
        }
      }
    }

    // Formato de moeda
    ['J', 'K', 'L'].forEach(col => {
      sheet.getColumn(col).numFmt = '#,##0.00';
    });
  }
}
