import { Page, Frame } from 'playwright';

/**
 * Dados de um procedimento
 */
export interface ProcedimentoData {
  dataRealizacao: string;
  codigoTabela: string;
  sequencial: string;
  codigoServico: string;
  descricaoServico: string;
  grauParticipacao: string;
  valorInformado: string;
  quantidadeExecutada: string;
  valorProcessado: string;
  valorLiberado: string;
  valorGlosa: string;
  codigoGlosa: string;
}

/**
 * Dados de uma guia extraida do protocolo
 */
export interface GuiaData {
  // Dados da Operadora
  registroANS: string;
  numeroDoDemorstrativo: string;
  nomeDaOperadora: string;
  cnpjOperadora: string;
  dataEmissao: string;
  // Dados do Prestador
  codigoNaOperadora: string;
  codigoCNES: string;
  // Dados do Lote/Protocolo
  numeroDolote: string;
  numeroDoProtocolo: string;
  dataDoProtocolo: string;
  codigoDaSituacaoDoProtocolo: string;
  // Dados da Guia
  numeroDaGuiaNoPrestador: string;
  numeroDaGuiaAtribuidaPelaOperadora: string;
  senha: string;
  numeroDaCarteira: string;
  codigoDaSituacaoDaGuia: string;
  sequencialDaReanaliseDaGuia: string;
  // Total da Guia
  valorInformadoGuia: string;
  valorProcessadoGuia: string;
  valorLiberadoGuia: string;
  valorGlosaGuia: string;
  // Total do Protocolo
  valorInformadoProtocolo: string;
  valorProcessadoProtocolo: string;
  valorLiberadoProtocolo: string;
  valorGlosaProtocolo: string;
  // Dados do Procedimento/Item
  dataRealizacao: string;
  codigoTabela: string;
  sequencialItem: string;
  codigoServico: string;
  descricaoServico: string;
  grauParticipacao: string;
  valorInformadoItem: string;
  quantidadeExecutada: string;
  valorProcessadoItem: string;
  valorLiberadoItem: string;
  valorGlosaItem: string;
  codigoGlosaItem: string;
  // Data de Pagamento (vindo do Demonstrativo)
  dataPagamento: string;
}

/**
 * Dados extraidos do protocolo via page.evaluate
 */
export interface DadosExtraidos {
  dadosOperadora: {
    registroANS: string;
    numeroDoDemorstrativo: string;
    nomeDaOperadora: string;
    cnpjOperadora: string;
    dataEmissao: string;
  };
  dadosPrestador: {
    codigoNaOperadora: string;
    codigoCNES: string;
  };
  dadosProtocolo: {
    numeroDolote: string;
    numeroDoProtocolo: string;
    dataDoProtocolo: string;
    codigoDaSituacaoDoProtocolo: string;
  };
  totaisProtocolo: {
    valorInformadoProtocolo: string;
    valorProcessadoProtocolo: string;
    valorLiberadoProtocolo: string;
    valorGlosaProtocolo: string;
  };
  guiasData: Array<{
    numeroDaGuiaNoPrestador: string;
    numeroDaGuiaAtribuidaPelaOperadora: string;
    senha: string;
    numeroDaCarteira: string;
    codigoDaSituacaoDaGuia: string;
    sequencialDaReanaliseDaGuia: string;
    valorInformadoGuia: string;
    valorProcessadoGuia: string;
    valorLiberadoGuia: string;
    valorGlosaGuia: string;
    procedimentos: ProcedimentoData[];
  }>;
}

/**
 * Interface para servico de login
 */
export interface ILoginService {
  login(page: Page, company: ICompany): Promise<boolean>;
  isLoggedIn(page: Page): Promise<boolean>;
}

/**
 * Interface para servico de protocolo
 */
export interface IProtocoloService {
  processarListaProtocolos(iframe: Frame, protocolos: unknown[]): Promise<GuiaData[]>;
  extrairDadosProtocolo(page: Page): Promise<GuiaData[]>;
}

/**
 * Interface para exportador de Excel
 */
export interface IExcelExporter {
  salvarExcel(data: GuiaData[], parcial?: boolean): Promise<string>;
}

/**
 * Interface de empresa (re-export para centralizacao)
 */
export interface ICompany {
  id: string;
  name: string;
  cpf: string;
  cnpj: string;
  password: string;
  cdReferencia: string[];
}

/**
 * Dados de pagamento extraídos do Demonstrativo
 */
export interface DemonstrativoPagamentoData {
  // Dados do Demonstrativo
  registroANS: string;
  nomeOperadora: string;
  cnpjOperadora: string;
  numeroDemonstrativo: string;
  dataEmissaoDemonstrativo: string;
  // Dados do Prestador
  codigoNaOperadora: string;
  nomeContratado: string;
  codigoCNES: string;
  // Dados do Pagamento
  dataPagamento: string;
  formaPagamento: string;
  banco: string;
  agencia: string;
  numeroConta: string;
  // Dados do Resumo/Protocolo
  dataProtocolo: string;
  numeroProtocolo: string;
  numeroLote: string;
  valorInformado: string;
  valorProcessado: string;
  valorLiberado: string;
  valorGlosa: string;
  // Dados da Guia
  numeroGuiaPrestador: string;
  numeroGuiaOperadora: string;
  senha: string;
  tipoPagamento: string;
  valorInformadoGuia: string;
  valorProcessadoGuia: string;
  valorLiberadoGuia: string;
  valorGlosaGuia: string;
}

/**
 * Resultado de pesquisa de demonstrativos
 */
export interface DemonstrativoSearchResult {
  operadora: string;
  codPrestador: string;
  tipoDemonstrativo: string;
  tipoSolicitacao: string;
  competencia: string;
  dataPagamento: string;
  checkboxValue: string;
  versao: string;
  valorInformado: string;
  valorProcessado: string;
  valorLiberado: string;
  valorGlosa: string;
}

/**
 * Parâmetros para pesquisa de demonstrativos
 */
export interface DemonstrativoSearchParams {
  cdReferencia: string;
  dataCompetenciaPagamento: string;
  cdQuinzena: '1' | '2';
  cnpjCpf: string;
}

/**
 * Parâmetros para gerar demonstrativo
 */
export interface DemonstrativoGenerateParams {
  resumoCiaVosSelecionadas: string[];
  cdReferencia: string;
  cdQuinzena: '1' | '2';
  cnpjCpf: string;
  tipoDemo: string;
  dataPagamento: string;
  dataCompetenciaPagamento: string;
}

/**
 * Interface para serviço de demonstrativo
 */
export interface IDemonstrativoService {
  pesquisarDemonstrativos(params: DemonstrativoSearchParams): Promise<DemonstrativoSearchResult[]>;
  gerarDemonstrativo(params: DemonstrativoGenerateParams): Promise<DemonstrativoPagamentoData[]>;
}

/**
 * Headers para exportacao Excel
 */
export const EXCEL_HEADERS: Record<keyof GuiaData, string> = {
  // Dados da Operadora
  registroANS: 'Registro ANS',
  numeroDoDemorstrativo: 'Numero do Demonstrativo',
  nomeDaOperadora: 'Nome da Operadora',
  cnpjOperadora: 'CNPJ Operadora',
  dataEmissao: 'Data Emissao',
  // Dados do Prestador
  codigoNaOperadora: 'Codigo na Operadora',
  codigoCNES: 'Codigo CNES',
  // Dados do Lote/Protocolo
  numeroDolote: 'Numero do Lote',
  numeroDoProtocolo: 'Numero do Protocolo',
  dataDoProtocolo: 'Data do Protocolo',
  codigoDaSituacaoDoProtocolo: 'Situacao do Protocolo',
  // Dados da Guia
  numeroDaGuiaNoPrestador: 'Guia Prestador',
  numeroDaGuiaAtribuidaPelaOperadora: 'Guia Operadora',
  senha: 'Senha',
  numeroDaCarteira: 'Carteirinha',
  codigoDaSituacaoDaGuia: 'Situacao da Guia',
  sequencialDaReanaliseDaGuia: 'Seq. Reanalise',
  // Total da Guia
  valorInformadoGuia: 'Valor Informado Guia',
  valorProcessadoGuia: 'Valor Processado Guia',
  valorLiberadoGuia: 'Valor Liberado Guia',
  valorGlosaGuia: 'Valor Glosa Guia',
  // Total do Protocolo
  valorInformadoProtocolo: 'Valor Informado Protocolo',
  valorProcessadoProtocolo: 'Valor Processado Protocolo',
  valorLiberadoProtocolo: 'Valor Liberado Protocolo',
  valorGlosaProtocolo: 'Valor Glosa Protocolo',
  // Dados do Procedimento/Item
  dataRealizacao: 'Data Realizacao',
  codigoTabela: 'Codigo Tabela',
  sequencialItem: 'Sequencial Item',
  codigoServico: 'Codigo Servico',
  descricaoServico: 'Descricao Servico',
  grauParticipacao: 'Grau Participacao',
  valorInformadoItem: 'Valor Informado Item',
  quantidadeExecutada: 'Qtd Executada',
  valorProcessadoItem: 'Valor Processado Item',
  valorLiberadoItem: 'Valor Liberado Item',
  valorGlosaItem: 'Valor Glosa Item',
  codigoGlosaItem: 'Codigo Glosa Item',
  // Data de Pagamento
  dataPagamento: 'Data Pagamento'
};
