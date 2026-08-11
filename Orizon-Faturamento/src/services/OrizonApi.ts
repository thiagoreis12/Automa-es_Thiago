import { logger } from '../utils/logger.js';

/**
 * Cliente das APIs REST do portal Orizon Fature (gateway 3scale/APIcast).
 *
 * Auth (confirmado ao vivo): headers `X-API-Key` (app) + `user_Key` (por-prestador)
 * MAIS o cookie de sessao autenticado. Por isso o transporte (OrizonHttp) e provido
 * pela sessao Playwright logada (context.request, que ja carrega o cookie).
 *
 * Endpoints verificados:
 *  - Lotes EXPORTADOS por periodo: GET /api/Lote/GetLote (Status_Lote_Id=5)
 *  - Guias de um lote:             GET /api/Guia/GetGuiasLote (Status_Guia_Id=5)
 */

const HOST_LOTE = 'https://rest-lote-fature-apicast-production.api.ocppr.orizon.com.br';
const HOST_GUIA = 'https://rest-guia-fature-apicast-production.api.ocppr.orizon.com.br';

export const STATUS_LOTE_EXPORTADO = 5;
export const STATUS_GUIA_EXPORTADA = 5;

/** Transporte HTTP autenticado. */
export interface OrizonHttp {
  getJson(url: string): Promise<unknown>;
  /** GET binario; devolve null em 204/sem-conteudo. */
  getBuffer(url: string): Promise<Buffer | null>;
}

/** Lote exportado (campos uteis do /api/Lote/GetLote). */
export interface LoteExportado {
  Lote_Id: number;
  Lote_Faturamento_Id: number; // id usado no download do XML auditado (NAO e o Lote_Id)
  Numero_Lote: string;
  Numero_Transacao: number; // protocolo
  Data_Transacao: string;
  Valor_Lote: number;
  Quantidade_Guia: number;
  Nm_Operadora: string;
  Reg_Ans: number;
  Status_Lote_Id: number;
  [k: string]: unknown;
}

/** Guia de um lote (campos uteis do /api/Guia/GetGuiasLote; 56 no total). */
export interface Guia {
  Guia_Id: number;
  Lote_Id: number;
  Numero_Guia_Prestador: string;
  Numero_Guia_Operadora: string;
  Codigo_Beneficiario: string;
  Nome_Beneficiario: string;
  Senha: string;
  Data_Emissao: string;
  Quantidade_Itens: number;
  Valor_Guia: number;
  Descricao_TipoGuia: string;
  Descricao_Operadora: string;
  Descricao_Versao_Tiss: string;
  Reg_ANS: number;
  Criticas: string;
  Guia_Criticada: unknown;
  Xml_Guia: string;
  [k: string]: unknown;
}

export interface OrizonApiConfig {
  prestadorId: number;
  pageSize?: number;
}

function toArray(v: unknown): any[] {
  if (Array.isArray(v)) return v;
  // algumas respostas HAL embrulham em { ... , items:[...] } — normaliza os casos comuns
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    for (const k of ['items', 'Items', 'data', 'Data', 'rows', 'Lotes', 'Guias']) {
      if (Array.isArray(o[k])) return o[k] as any[];
    }
  }
  return [];
}

export class OrizonApi {
  private readonly pageSize: number;

  constructor(
    private readonly http: OrizonHttp,
    private readonly cfg: OrizonApiConfig
  ) {
    this.pageSize = cfg.pageSize ?? 200;
  }

  /** Busca com paginacao generica (StartRow/PageSize) ate a pagina vir incompleta. */
  private async paginar(montarUrl: (startRow: number, pageSize: number) => string, label: string): Promise<any[]> {
    const todos: any[] = [];
    let startRow = 0;
    let guard = 0;
    while (guard++ < 10000) {
      const url = montarUrl(startRow, this.pageSize);
      const json = await this.http.getJson(url);
      const pagina = toArray(json);
      todos.push(...pagina);
      if (pagina.length < this.pageSize) break; // ultima pagina
      startRow += this.pageSize;
    }
    logger.debug(`${label}: ${todos.length} itens (paginado)`);
    return todos;
  }

  /** Lotes EXPORTADOS no periodo (datas em AAAA-MM-DD). */
  async listarLotesExportados(dtInicial: string, dtFinal: string): Promise<LoteExportado[]> {
    const lotes = (await this.paginar(
      (startRow, pageSize) =>
        `${HOST_LOTE}/api/Lote/GetLote?dt_Inicial=${dtInicial}&dt_Final=${dtFinal}` +
        `&StartRow=${startRow}&PageSize=${pageSize}&Status_Lote_Id=${STATUS_LOTE_EXPORTADO}` +
        `&Prestador_Id=${this.cfg.prestadorId}`,
      'lotes exportados'
    )) as LoteExportado[];
    logger.info(`Lotes exportados no periodo ${dtInicial}..${dtFinal}: ${lotes.length}`);
    return lotes;
  }

  /** Guias (exportadas) de um lote. */
  async listarGuias(loteId: number): Promise<Guia[]> {
    const guias = (await this.paginar(
      (startRow, pageSize) =>
        `${HOST_GUIA}/api/Guia/GetGuiasLote?Prestador_Id=${this.cfg.prestadorId}&Lote_Id=${loteId}` +
        `&Status_Guia_Id=${STATUS_GUIA_EXPORTADA}&nr_startrows=${startRow}&nr_pagessize=${pageSize}`,
      `guias do lote ${loteId}`
    )) as Guia[];
    return guias;
  }
}
