import AdmZip from 'adm-zip';
import { writeFileSync, mkdirSync, existsSync } from 'fs';
import path from 'path';
import { ApiClient } from './ApiClient.js';
import { logger } from '../utils/logger.js';
import { parseForm, extractAnaliseTokens, extractBrokerReturn, parseAnaliseList, type LinhaLista } from '../utils/html.js';
import type { Company } from '../config/companies.js';

const FATURAMENTO = '/assimcsp/tei/faturamento.csp';
const BROKER = '/assimcsp/tei/%25CSP.Broker.cls';
const ATALHO_FORM = 'atalho.A002.M001.I001';

export interface ResultadoCaminho {
  ok: boolean;
  path?: string;
  status: string;
  mensagem: string;
}

/**
 * Cliente do fluxo de Demonstrativo de Analise de Conta da ASSIM (100% HTTP).
 *
 * Fluxo (Cache CSP): login (POST evento=entrar) -> POST evento=demonstrativo ->
 * raspa os tokens de HyperEvent (por-sessao) -> por mes, broker lista os
 * protocolos -> por protocolo, broker devolve o caminho do ZIP -> baixa o ZIP e
 * extrai o XML TISS. Ver docs/PORTAL-ASSIM.md.
 */
export class AssimClient {
  private itemToken?: string;
  private listToken?: string;

  constructor(
    private readonly company: Company,
    private readonly api: ApiClient = new ApiClient()
  ) {}

  /** Resolve a action do form (que vem relativa, ex.: "faturamento.csp") sob /assimcsp/tei/. */
  private resolveAction(action?: string): string {
    if (!action) return FATURAMENTO;
    try {
      return new URL(action, 'https://sirius.assim.com.br/assimcsp/tei/faturamento.csp').pathname;
    } catch {
      return FATURAMENTO;
    }
  }

  /** GET login -> POST credenciais (evento=entrar). Lanca se nao logar. */
  async login(): Promise<void> {
    const pagina = await this.api.get(FATURAMENTO);
    const form = parseForm(pagina.html, 'login');
    if (!form) throw new Error('Form de login nao encontrado na pagina inicial');

    const fields: Record<string, string> = {
      ...form.fields,
      evento: 'entrar',
      login: this.company.credenciado,
      password: this.company.password,
      enviar: 'S',
    };
    if (this.company.dental) fields.dental = 'on';
    else delete fields.dental;

    const resp = await this.api.postForm(this.resolveAction(form.action), fields);

    const logado =
      parseForm(resp.html, ATALHO_FORM) !== null || /executar\(\s*['"]demonstrativo['"]/.test(resp.html);
    if (!logado) {
      throw new Error('Login falhou (credenciado/senha?) — pagina pos-login sem o menu de Demonstrativos');
    }
    logger.info(`Login OK: ${this.company.name} (credenciado ${this.company.credenciado})`);

    // Abre a tela de Demonstrativo e raspa os tokens de HyperEvent
    await this.abrirDemonstrativo(resp.html);
  }

  /** POST evento=demonstrativo (via form atalho) e raspa os tokens da tela. */
  private async abrirDemonstrativo(htmlAtual: string): Promise<void> {
    const atalho = parseForm(htmlAtual, ATALHO_FORM);
    if (!atalho) throw new Error('Form de navegacao (atalho) nao encontrado apos login');

    const fields = { ...atalho.fields, evento: 'demonstrativo' };
    const resp = await this.api.postForm(this.resolveAction(atalho.action), fields);

    const { itemToken, listToken } = extractAnaliseTokens(resp.html);
    if (!itemToken || !listToken) {
      throw new Error(
        `Tokens de HyperEvent nao encontrados na tela de demonstrativo (item=${!!itemToken}, list=${!!listToken})`
      );
    }
    this.itemToken = itemToken;
    this.listToken = listToken;
    logger.debug('Tokens de demonstrativo raspados (item/list).');
  }

  /** Monta e envia uma chamada ao broker; devolve o valor de retorno (sem envelope). */
  private async broker(token: string, args: string[]): Promise<string> {
    let body = `WARGC=${args.length}&WEVENT=${token}`;
    args.forEach((a, i) => {
      body += `&WARG_${i + 1}=${encodeURIComponent(a)}`;
    });
    const resp = await this.api.postForm(BROKER, {}, body);
    return extractBrokerReturn(resp.html);
  }

  /** Lista os protocolos de Analise de um mes (YYYYMM). Mes vazio -> []. */
  async listarMes(anoMes: string): Promise<LinhaLista[]> {
    if (!this.listToken) throw new Error('listToken ausente — chame login() primeiro');
    const raw = await this.broker(this.listToken, [this.company.credenciado, anoMes]);
    const linhas = parseAnaliseList(raw);
    logger.info(`  ${anoMes}: ${linhas.length} demonstrativo(s) de analise`);
    return linhas;
  }

  /** Pede ao broker o caminho do ZIP de um protocolo. */
  async caminhoDemonstrativo(protocolo: string): Promise<ResultadoCaminho> {
    if (!this.itemToken) throw new Error('itemToken ausente — chame login() primeiro');
    const st = await this.broker(this.itemToken, [this.company.credenciado, protocolo]);
    // st = "status|mensagem^caminho"
    const [statusMsg, caminho] = st.split('^');
    const [status, ...msg] = (statusMsg || '').split('|');
    const ok = status.trim() === '00' && !!caminho;
    return { ok, path: caminho, status: status.trim(), mensagem: msg.join('|').trim() };
  }

  /**
   * Baixa o ZIP do demonstrativo de um protocolo e extrai o XML para destDir.
   * Nome DETERMINISTICO (regra do projeto): analise_conta_{credenciado}_{protocolo}.xml.
   * Retorna o caminho do XML salvo, ou null se indisponivel.
   */
  async baixarDemonstrativo(protocolo: string, destDir: string): Promise<string | null> {
    const res = await this.caminhoDemonstrativo(protocolo);
    if (!res.ok || !res.path) {
      logger.warn(`  Protocolo ${protocolo}: indisponivel (${res.status} ${res.mensagem})`);
      return null;
    }

    const { status, buffer } = await this.api.getBuffer(`/${res.path.replace(/^\//, '')}`);
    if (status !== 200 || buffer.length === 0) {
      logger.warn(`  Protocolo ${protocolo}: download do ZIP falhou (HTTP ${status})`);
      return null;
    }

    let xmlBuffer: Buffer;
    try {
      const zip = new AdmZip(buffer);
      const xmlEntry = zip.getEntries().find((e) => e.entryName.toLowerCase().endsWith('.xml'));
      if (!xmlEntry) {
        logger.warn(`  Protocolo ${protocolo}: ZIP sem XML dentro`);
        return null;
      }
      xmlBuffer = xmlEntry.getData();
    } catch (error) {
      logger.warn(`  Protocolo ${protocolo}: erro ao extrair ZIP: ${(error as Error).message}`);
      return null;
    }

    if (!existsSync(destDir)) mkdirSync(destDir, { recursive: true });
    const filename = `analise_conta_${this.company.credenciado}_${protocolo}.xml`;
    const filePath = path.join(destDir, filename);
    writeFileSync(filePath, xmlBuffer);
    logger.info(`  XML salvo: ${filename}`);
    return filePath;
  }
}
