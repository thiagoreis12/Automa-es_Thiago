# Recebimento-Klini Implementation Plan (rev. pós-captura ao vivo)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Por competência, para **cada prestador** de cada login, raspar do portal Klini a **Análise** e o **Pagamento** para **CSV** (HTTP puro após login via browser); PDFs opcionais (`--pdf`, via browser).

**Architecture:** Login via `KliniSession` (Playwright) — 1 login expõe N prestadores (`<select name=prestador>`), itera todos. Dados = POST nas `.action` do Struts → **tabela server-HTML** → parser header-driven → CSV. Reusa a infra do `Recebimento-LeveSaude` (HttpClient cookie-jar/latin1/retry, config, utils). PDF (opt-in) = token DWR gerado **na página** (browser) + download HTTP.

**Tech Stack:** TypeScript (ESM, NodeNext) + tsx + vitest + Playwright. Node 20+.

## Global Constraints

- **Portal:** `https://portalplano.klinisaude.com.br`. Encoding **latin1** (HttpClient já decodifica).
- **Endpoints (CONFIRMADOS ao vivo, ver `docs/PORTAL-KLINI.md`):**
  - Análise: `POST /pls_montarTelaDemonstrativoAnalise.action?ieGeraLogAcesso=S`.
  - Pagamento: `POST /pls_montarTelaDemonstrativoPagamentoNovaTela.action?ieGeraLogAcesso=S`.
  - Filtro: `dtInicio`, `dtFinal` (**DD/MM/AAAA**), `ieStatus` (opcional), `IE_ITENS_MANUAIS` (`T`=todos).
- **Colunas Análise (10):** `0 Todos | 1 Lote | 2 Protocolo | 3 Origem | 4 Mês comp | 5 Prestador | 6 Tipo de guia | 7 Vl apresent | 8 Vl liberado | 9 Status do protocolo`.
- **Colunas Pagamento (7):** `0 ações | 1 Lote | 2 Competência | 3 Período | 4 Título | 5 Dt vencimento | 6 Vl líquido`.
- **Multi-prestador:** prestador é escopo de sessão (escolhido no login); **iterar todos** e gerar **saída por prestador** (subpasta por nome). Esta conta: 2 prestadores.
- **Login:** browser (`KliniSession`), campos `nmUsuario`/`dsSenha`/`tipoUsuario=E`/`<select prestador>`, botão Entrar → `verificarRegras(false)`. **Nunca** contornar captcha; credenciais do `companies.local.json` (gitignored); **nunca** logar/echoar senha/`JSESSIONID`/token.
- **PDF:** opt-in `--pdf`. Token DWR é **browser-bound** (`montarRelatorioDemoPag`/`montarRelatorioAnaliseConta` na página → URL `pls_imprimirDemonstrativoPagamento.action?relat=<token>`), PDF baixado por HTTP.
- **Saída determinística, sem timestamp** (re-rodar sobrescreve): `downloads/{competencia}/{Prestador}/analise.csv` + `pagamento.csv` (+ `pdf/*.pdf` com `--pdf`) + `downloads/{competencia}/relatorio-falhas.csv`.
- **CSV:** separador `;`, latin1, `\r\n`.
- **Commits** terminam com `Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>`.
- **Comandos:** typecheck `node node_modules/typescript/bin/tsc --noEmit`; testes `node node_modules/vitest/vitest.mjs run`.
- Registrar melhorias em `MELHORIAS-OPERADORAS.md`.

---

### Task 1 — CONCLUÍDA (scaffold + mapeamento ao vivo)

Feita pelo controlador. Commit `4941108`. Scaffold copiado do `Recebimento-LeveSaude` (HttpClient/config/utils, baseUrl+Referer→klinisaude), `docs/PORTAL-KLINI.md` com os endpoints/colunas/campos **confirmados ao vivo**. Typecheck limpo, 8 testes copiados verdes. **Não re-executar.**

---

### Task 2: `config/periodos.ts` — competência (MM/AAAA) → datas

**Files:** Create `src/config/periodos.ts`; Test `src/config/__tests__/periodos.test.ts`

**Interfaces — Produces:**
```ts
interface Competencia { mesIni: string; mesFim: string; deData: string; ateData: string; }
function normalizarCompetencia(v: string): string | null;   // 'M/AAAA'|'MM/AAAA'|'AAAA-MM' -> 'MM/AAAA'
function getCompetencia(cli?: { competencia?: string; de?: string; ate?: string }): Competencia;
function slugCompetencia(c: Competencia): string;            // '06-2026' | '05-2026_a_07-2026'
```
`deData`='01/MM/AAAA' (mesIni); `ateData`='DD/MM/AAAA' (último dia de mesFim). Os `.action` filtram por `dtInicio=deData`/`dtFinal=ateData`.

- [ ] **Step 1: Teste (falhando)** — `src/config/__tests__/periodos.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { normalizarCompetencia, getCompetencia, slugCompetencia } from '../periodos.js';

describe('normalizarCompetencia', () => {
  it('MM/AAAA', () => expect(normalizarCompetencia('06/2026')).toBe('06/2026'));
  it('M/AAAA -> zero', () => expect(normalizarCompetencia('6/2026')).toBe('06/2026'));
  it('AAAA-MM', () => expect(normalizarCompetencia('2026-06')).toBe('06/2026'));
  it('lixo', () => expect(normalizarCompetencia('xx')).toBeNull());
  it('mes invalido', () => expect(normalizarCompetencia('13/2026')).toBeNull());
});
describe('getCompetencia', () => {
  it('competencia unica', () => expect(getCompetencia({ competencia: '06/2026' }))
    .toEqual({ mesIni:'06/2026', mesFim:'06/2026', deData:'01/06/2026', ateData:'30/06/2026' }));
  it('de/ate (fev bissexto)', () => { const c=getCompetencia({ de:'02/2024', ate:'03/2024' });
    expect(c.deData).toBe('01/02/2024'); expect(c.ateData).toBe('31/03/2024'); });
});
describe('slugCompetencia', () => {
  it('mesmo mes', () => expect(slugCompetencia({mesIni:'06/2026',mesFim:'06/2026',deData:'01/06/2026',ateData:'30/06/2026'})).toBe('06-2026'));
  it('intervalo', () => expect(slugCompetencia({mesIni:'05/2026',mesFim:'07/2026',deData:'01/05/2026',ateData:'31/07/2026'})).toBe('05-2026_a_07-2026'));
});
```
- [ ] **Step 2: Rodar (FAIL)** — `node node_modules/vitest/vitest.mjs run src/config/__tests__/periodos.test.ts` → FAIL (módulo ausente).
- [ ] **Step 3: Implementar** — `src/config/periodos.ts`:
```ts
import 'dotenv/config';
export interface Competencia { mesIni: string; mesFim: string; deData: string; ateData: string; }

export function normalizarCompetencia(v: string): string | null {
  const s = (v || '').trim();
  let m = s.match(/^(\d{1,2})\/(\d{4})$/);
  if (m) { const mm = m[1].padStart(2, '0'); return +mm >= 1 && +mm <= 12 ? `${mm}/${m[2]}` : null; }
  m = s.match(/^(\d{4})-(\d{2})$/);
  if (m) return +m[2] >= 1 && +m[2] <= 12 ? `${m[2]}/${m[1]}` : null;
  return null;
}
function ultimoDia(mesAAAA: string): string {
  const [mm, aaaa] = mesAAAA.split('/').map(Number);
  const d = new Date(aaaa, mm, 0).getDate();
  return `${String(d).padStart(2, '0')}/${String(mm).padStart(2, '0')}/${aaaa}`;
}
function comp(mesIni: string, mesFim: string): Competencia {
  return { mesIni, mesFim, deData: `01/${mesIni}`, ateData: ultimoDia(mesFim) };
}
export function getCompetencia(cli?: { competencia?: string; de?: string; ate?: string }): Competencia {
  const u = cli?.competencia ? normalizarCompetencia(cli.competencia) : null;
  if (u) return comp(u, u);
  const d = cli?.de ? normalizarCompetencia(cli.de) : null;
  const a = cli?.ate ? normalizarCompetencia(cli.ate) : null;
  if (d && a) return comp(d, a);
  const eu = process.env.COMPETENCIA ? normalizarCompetencia(process.env.COMPETENCIA) : null;
  if (eu) return comp(eu, eu);
  const ed = process.env.COMP_DE ? normalizarCompetencia(process.env.COMP_DE) : null;
  const ea = process.env.COMP_ATE ? normalizarCompetencia(process.env.COMP_ATE) : null;
  if (ed && ea) return comp(ed, ea);
  const h = new Date();
  const mes = `${String(h.getMonth() + 1).padStart(2, '0')}/${h.getFullYear()}`;
  return comp(mes, mes);
}
export function slugCompetencia(c: Competencia): string {
  const s = (m: string) => m.replace('/', '-');
  return c.mesIni === c.mesFim ? s(c.mesIni) : `${s(c.mesIni)}_a_${s(c.mesFim)}`;
}
```
- [ ] **Step 4: Rodar (PASS).**
- [ ] **Step 5: Commit** — `git add Recebimento-Klini/src/config/periodos.ts Recebimento-Klini/src/config/__tests__/periodos.test.ts && git commit -m "feat(Recebimento-Klini): periodos por competencia -> dtInicio/dtFinal` (+ trailer).

---

### Task 3: `HtmlParser.ts` — `parseForm` + `parseTabela` + `parseAnalise` + `parsePagamento` + `parsePrestadores`

**Files:** Create `src/services/HtmlParser.ts`, `src/services/__tests__/HtmlParser.test.ts`

**Interfaces — Produces:**
```ts
interface ParsedForm { action: string; fields: Record<string, string>; }
function parseForm(html: string, formNameOrId: string): ParsedForm | null;
interface LinhaAnalise { lote: string; protocolo: string; mesComp: string; tipoGuia: string; vlApresentado: string; vlLiberado: string; status: string; }
function parseAnalise(html: string): LinhaAnalise[];
interface LinhaPagamento { lote: string; competencia: string; periodo: string; titulo: string; dtVencimento: string; vlLiquido: string; }
function parsePagamento(html: string): LinhaPagamento[];
interface PrestadorOpt { value: string; nome: string; }
function parsePrestadores(html: string): PrestadorOpt[];  // options do <select name=prestador> do login
```

> **Design header-driven (robusto):** `parseTabela(html, colMatchers, chaveField)` acha a tabela de dados, lê a **linha de cabeçalho** p/ mapear rótulo→índice de coluna, e extrai cada linha de dados (aquela cujo `chaveField` é numérico). Assim não dependemos de índice fixo nem da presença do onclick de PDF. Colunas confirmadas em `docs/PORTAL-KLINI.md`.

- [ ] **Step 1: Teste (falhando)** — `src/services/__tests__/HtmlParser.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { parseForm, parseAnalise, parsePagamento, parsePrestadores } from '../HtmlParser.js';

const ANALISE = `<table>
<tr><th>Todos</th><th>Lote</th><th>Protocolo</th><th>Origem</th><th>M&ecirc;s comp</th><th>Prestador</th><th>Tipo de guia</th><th>Vl apresent</th><th>Vl liberado</th><th>Status do protocolo</th></tr>
<tr><td><input type=checkbox></td><td>13141</td><td>203412</td><td>XML</td><td>06/2026</td><td>PRONTOBABY</td><td>Guia de resumo de Interna&ccedil;&atilde;o</td><td>1.234,56</td><td>1.200,00</td><td>Analisado</td></tr>
<tr><td><input type=checkbox></td><td>13103</td><td>203906</td><td>XML</td><td>06/2026</td><td>PRONTOBABY</td><td>Guia de SP/SADT</td><td>500,00</td><td>0,00</td><td>Liberado para pagamento</td></tr>
</table>`;
const PAGAMENTO = `<table>
<tr><td></td><td>Lote</td><td>Compet&ecirc;ncia</td><td>Per&iacute;odo</td><td>T&iacute;tulo</td><td>Dt vencimento</td><td>Vl l&iacute;quido</td></tr>
<tr><td><img></td><td>24211</td><td>01/06/2026</td><td>Recurso de Glosas</td><td></td><td>14/07/2026</td><td>0,00</td></tr>
</table>`;
const LOGIN = `<form name="Login"><select name="prestador">
<option value="">Selecione</option><option value="5">33472200000104 - PRONTOBABY HOSPITAL</option><option value="8">30297899000117 - IEP INSTITUTO</option>
</select></form>`;

describe('parseForm', () => {
  it('action + inputs', () => {
    const f = parseForm(`<form name="f1" action="x.action"><input type="hidden" name="a" value="1"><input name="b" value="2"></form>`, 'f1');
    expect(f?.action).toBe('x.action'); expect(f?.fields).toEqual({ a:'1', b:'2' });
  });
});
describe('parseAnalise', () => {
  it('mapeia colunas pelo cabecalho', () => {
    const r = parseAnalise(ANALISE);
    expect(r).toHaveLength(2);
    expect(r[0]).toEqual({ lote:'13141', protocolo:'203412', mesComp:'06/2026', tipoGuia:'Guia de resumo de Internacao', vlApresentado:'1.234,56', vlLiberado:'1.200,00', status:'Analisado' });
    expect(r[1].tipoGuia).toBe('Guia de SP/SADT'); expect(r[1].status).toBe('Liberado para pagamento');
  });
  it('dedupe por protocolo', () => expect(parseAnalise(ANALISE + ANALISE)).toHaveLength(2));
});
describe('parsePagamento', () => {
  it('mapeia colunas', () => {
    const r = parsePagamento(PAGAMENTO);
    expect(r).toHaveLength(1);
    expect(r[0]).toEqual({ lote:'24211', competencia:'01/06/2026', periodo:'Recurso de Glosas', titulo:'', dtVencimento:'14/07/2026', vlLiquido:'0,00' });
  });
});
describe('parsePrestadores', () => {
  it('le options do select prestador (ignora vazio)', () => {
    const r = parsePrestadores(LOGIN);
    expect(r).toHaveLength(2);
    expect(r[0]).toEqual({ value:'5', nome:'33472200000104 - PRONTOBABY HOSPITAL' });
    expect(r[1].value).toBe('8');
  });
});
```
- [ ] **Step 2: Rodar (FAIL).**
- [ ] **Step 3: Implementar** — `src/services/HtmlParser.ts`:
```ts
/** Parsing do HTML do portal Klini (Struts, server-rendered). */
export interface ParsedForm { action: string; fields: Record<string, string>; }
export interface LinhaAnalise { lote: string; protocolo: string; mesComp: string; tipoGuia: string; vlApresentado: string; vlLiberado: string; status: string; }
export interface LinhaPagamento { lote: string; competencia: string; periodo: string; titulo: string; dtVencimento: string; vlLiquido: string; }
export interface PrestadorOpt { value: string; nome: string; }

function decodeEntities(s: string): string {
  return s.replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&nbsp;/g,' ')
    .replace(/&ccedil;/g,'c').replace(/&(?:atilde|aacute|agrave|acirc|atilde);/g,'a').replace(/&(?:eacute|ecirc|egrave);/g,'e')
    .replace(/&(?:iacute);/g,'i').replace(/&(?:oacute|otilde|ocirc);/g,'o').replace(/&(?:uacute);/g,'u');
}
function attr(tag: string, name: string): string | undefined {
  const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return m ? decodeEntities(m[1] ?? m[2] ?? m[3] ?? '') : undefined;
}
function cellText(td: string): string { return decodeEntities(td.replace(/<[^>]*>/g,'').replace(/\s+/g,' ').trim()); }
function rowsOf(html: string): string[] { return [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(m => m[1]); }
function cellsOf(rowHtml: string): string[] { return [...rowHtml.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(c => cellText(c[1])); }

export function parseForm(html: string, formNameOrId: string): ParsedForm | null {
  const esc = formNameOrId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const openRe = new RegExp(`<form\\b[^>]*\\b(?:name|id)\\s*=\\s*(?:"${esc}"|'${esc}'|${esc}(?=[\\s/>]))[^>]*>`, 'i');
  const open = html.match(openRe);
  if (!open || open.index === undefined) return null;
  const start = open.index + open[0].length;
  const closeIdx = html.indexOf('</form', start);
  const block = closeIdx >= 0 ? html.slice(start, closeIdx) : html.slice(start);
  const action = attr(open[0], 'action') || '';
  const fields: Record<string, string> = {};
  for (const m of block.matchAll(/<input\b[^>]*>/gi)) {
    const name = attr(m[0], 'name'); if (!name) continue;
    const type = (attr(m[0], 'type') || 'text').toLowerCase();
    if (type === 'checkbox' || type === 'radio') { if (/\bchecked\b/i.test(m[0])) fields[name] = attr(m[0], 'value') || 'on'; continue; }
    fields[name] = attr(m[0], 'value') || '';
  }
  return { action, fields };
}

/**
 * Parser header-driven: acha a tabela cujo cabecalho casa >=metade dos matchers, mapeia
 * rotulo->indice, e extrai as linhas de dados (cujo campo `chave` e numerico). dedupe por chave.
 */
function parseTabela<T extends Record<string, string>>(
  html: string, colMatchers: { [K in keyof T]: RegExp }, chave: keyof T
): T[] {
  const fields = Object.keys(colMatchers) as (keyof T)[];
  const rows = rowsOf(html);
  // 1) achar a linha de cabecalho (casa a maioria dos matchers)
  let headerIdx = -1, colIndex: Partial<Record<keyof T, number>> = {};
  for (let i = 0; i < rows.length; i++) {
    const cells = cellsOf(rows[i]);
    if (cells.length < 2) continue;
    const map: Partial<Record<keyof T, number>> = {};
    let hits = 0;
    for (const f of fields) { const idx = cells.findIndex(c => colMatchers[f].test(c)); if (idx >= 0 && map[f] === undefined) { map[f] = idx; hits++; } }
    if (hits >= Math.ceil(fields.length / 2)) { headerIdx = i; colIndex = map; break; }
  }
  if (headerIdx < 0) return [];
  // 2) extrair linhas de dados apos o cabecalho
  const out: T[] = []; const vistos = new Set<string>();
  const chaveIdx = colIndex[chave];
  if (chaveIdx === undefined) return [];
  for (let i = headerIdx + 1; i < rows.length; i++) {
    const cells = cellsOf(rows[i]);
    const chaveVal = cells[chaveIdx] || '';
    if (!/^\d+$/.test(chaveVal)) continue;
    if (vistos.has(chaveVal)) continue;
    vistos.add(chaveVal);
    const obj = {} as T;
    for (const f of fields) { const idx = colIndex[f]; (obj[f] as string) = idx !== undefined ? (cells[idx] ?? '') : ''; }
    out.push(obj);
  }
  return out;
}

export function parseAnalise(html: string): LinhaAnalise[] {
  return parseTabela<LinhaAnalise>(html, {
    lote: /^lote$/i, protocolo: /protocolo/i, mesComp: /m[eê]s\s*comp/i, tipoGuia: /tipo\s*de\s*guia/i,
    vlApresentado: /apresent/i, vlLiberado: /liberad/i, status: /status/i,
  }, 'protocolo');
}
export function parsePagamento(html: string): LinhaPagamento[] {
  return parseTabela<LinhaPagamento>(html, {
    lote: /^lote$/i, competencia: /compet[eê]ncia/i, periodo: /per[ií]odo/i, titulo: /t[ií]tulo/i,
    dtVencimento: /venciment/i, vlLiquido: /l[ií]quido/i,
  }, 'lote');
}

/** Options do <select name="prestador"> do form de login (ignora value vazio). */
export function parsePrestadores(html: string): PrestadorOpt[] {
  const sel = html.match(/<select\b[^>]*\bname\s*=\s*["']?prestador["']?[^>]*>([\s\S]*?)<\/select>/i);
  if (!sel) return [];
  const out: PrestadorOpt[] = [];
  for (const m of sel[1].matchAll(/<option\b[^>]*\bvalue\s*=\s*["']([^"']*)["'][^>]*>([\s\S]*?)<\/option>/gi)) {
    const value = m[1].trim(); if (!value) continue;
    out.push({ value, nome: decodeEntities(m[2].replace(/<[^>]*>/g, '').trim()) });
  }
  return out;
}
```
- [ ] **Step 4: Rodar (PASS).**
- [ ] **Step 5: Commit** — parsers + testes (+ trailer).

---

### Task 4: `browser/KliniSession.ts` — login via browser + enumerar prestadores

**Files:** Create `src/browser/KliniSession.ts`

**Interfaces — Produces:**
```ts
interface SessaoKlini { prestadorValue: string; prestadorNome: string; cookies: Record<string,string>; }
class KliniSession {
  constructor(acesso: Acesso);
  obterSessoes(): Promise<SessaoKlini[]>;  // 1 login por prestador do <select>; retorna 1 sessao por prestador
  fechar(): Promise<void>;
}
```

> **Sem unit test** (precisa do portal real; validado no e2e Task 8, como o `LeveSession`). Login: `goto('/montaTelaLogin.action')` (ou `/`), `fill('#nmUsuario')`, `fill('#dsSenha')`, garantir `tipoUsuario=E`; ler as options de `select[name=prestador]` (usar `parsePrestadores` no HTML da página); para **cada** prestador: selecionar a option, clicar "Entrar" (`verificarRegras(false)`), aguardar sair da tela de login (o frame `principal` deixa de conter `montaTelaLogin`), capturar `document.cookie`→cookies; guardar `{prestadorValue, prestadorNome, cookies}`; voltar à tela de login p/ o próximo. `HEADLESS` respeita env (default headed p/ recaptcha eventual, = LeveSession).

- [ ] **Step 1: Implementar** — `src/browser/KliniSession.ts`:
```ts
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { logger } from '../utils/logger.js';
import { parsePrestadores } from '../services/HtmlParser.js';
import type { Acesso } from '../config/companies.js';

const BASE = 'https://portalplano.klinisaude.com.br';
const LOGIN_URL = `${BASE}/montaTelaLogin.action`;

export interface SessaoKlini { prestadorValue: string; prestadorNome: string; cookies: Record<string, string>; }

export class KliniSession {
  private browser?: Browser;
  private context?: BrowserContext;
  constructor(private readonly acesso: Acesso) {}

  async obterSessoes(): Promise<SessaoKlini[]> {
    const headless = process.env.HEADLESS === 'true';
    this.browser = await chromium.launch({ headless, args: ['--disable-blink-features=AutomationControlled'] });
    this.context = await this.browser.newContext({
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
      viewport: { width: 1366, height: 768 },
    });
    const page = await this.context.newPage();
    await page.goto(LOGIN_URL, { waitUntil: 'domcontentloaded' });
    const prestadores = parsePrestadores(await page.content());
    if (prestadores.length === 0) throw new Error(`Acesso ${this.acesso.id}: nenhum prestador no select de login.`);

    const sessoes: SessaoKlini[] = [];
    for (const p of prestadores) {
      try {
        await this.efetuarLogin(page, p.value);
        const cookies: Record<string, string> = {};
        for (const c of await this.context.cookies()) cookies[c.name] = c.value;
        sessoes.push({ prestadorValue: p.value, prestadorNome: p.nome, cookies });
        logger.info(`Login OK: ${this.acesso.id} / prestador ${p.nome}`);
      } catch (e) {
        logger.error(`Login falhou p/ prestador ${p.nome}: ${e instanceof Error ? e.message : e}`);
      }
      // volta p/ a tela de login p/ o proximo prestador
      await page.goto(LOGIN_URL, { waitUntil: 'domcontentloaded' }).catch(() => {});
    }
    if (sessoes.length === 0) throw new Error(`Acesso ${this.acesso.id}: nenhum login bem-sucedido.`);
    return sessoes;
  }

  private async efetuarLogin(page: Page, prestadorValue: string): Promise<void> {
    await page.fill('#nmUsuario', this.acesso.usuario);
    await page.fill('#dsSenha', this.acesso.senha);
    await page.selectOption('select[name="prestador"]', prestadorValue).catch(() => {});
    await page.selectOption('select[name="tipoUsuario"]', 'E').catch(() => {});
    await page.locator('button:has-text("Entrar"), input[value="Entrar"], #btnEntrar').first().click();
    // sucesso: sai da tela de login (aguarda o menu/pagina principal)
    await page.waitForFunction(() => !/montaTelaLogin/i.test(document.documentElement.innerHTML), null, { timeout: 30000 });
  }

  async fechar(): Promise<void> {
    await this.context?.close().catch(() => {});
    await this.browser?.close().catch(() => {});
    this.context = undefined; this.browser = undefined;
  }
}
```
- [ ] **Step 2: Typecheck** — `node node_modules/typescript/bin/tsc --noEmit` → sem erros.
- [ ] **Step 3: Commit** — KliniSession (+ trailer). (Sem teste unitário; e2e na Task 8.)

---

### Task 5: `services/KliniClient.ts` — login + `listarAnalise` + `listarPagamento`

**Files:** Create `src/services/KliniClient.ts`, `src/services/__tests__/KliniClient.listar.test.ts`

**Interfaces — Produces:**
```ts
class KliniClient {
  constructor(acesso: Acesso, http?: HttpClient);
  semear(cookies: Record<string,string>): void;
  listarAnalise(c: Competencia, ieStatus?: string): Promise<LinhaAnalise[]>;
  listarPagamento(c: Competencia): Promise<LinhaPagamento[]>;
}
```

> Cada método: `POST` na `.action` com `dtInicio=c.deData`, `dtFinal=c.ateData`, `IE_ITENS_MANUAIS='T'` (+ `ieStatus` na análise) → parseia a tabela. A sessão (cookies do prestador) é semeada antes por quem orquestra (Task 7). Teste com `HttpClient` fake.

- [ ] **Step 1: Teste (falhando)** — `src/services/__tests__/KliniClient.listar.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { KliniClient } from '../KliniClient.js';
import type { HttpClient, HttpResponse } from '../HttpClient.js';
import type { Acesso } from '../../config/companies.js';
import type { Competencia } from '../../config/periodos.js';

const acesso: Acesso = { id:'pb', name:'PB', usuario:'U', senha:'P' };
const comp: Competencia = { mesIni:'06/2026', mesFim:'06/2026', deData:'01/06/2026', ateData:'30/06/2026' };
const ANALISE = `<table><tr><th>Lote</th><th>Protocolo</th><th>Mes comp</th><th>Tipo de guia</th><th>Vl apresent</th><th>Vl liberado</th><th>Status do protocolo</th></tr>
<tr><td>13141</td><td>203412</td><td>06/2026</td><td>Guia de SP/SADT</td><td>500,00</td><td>0,00</td><td>Analisado</td></tr></table>`;
const PAGTO = `<table><tr><td></td><td>Lote</td><td>Competencia</td><td>Periodo</td><td>Titulo</td><td>Dt vencimento</td><td>Vl liquido</td></tr>
<tr><td></td><td>24211</td><td>01/06/2026</td><td>Glosas</td><td></td><td>14/07/2026</td><td>0,00</td></tr></table>`;

function fakeHttp(html: string): HttpClient {
  const resp: HttpResponse = { status:200, url:'u', html };
  return { get: async () => resp, postForm: async () => resp, hasCookie: () => true, getCookie: () => 'x', setCookiesFromPairs: () => {} } as unknown as HttpClient;
}
describe('listarAnalise', () => {
  it('POST -> parseAnalise', async () => {
    const r = await new KliniClient(acesso, fakeHttp(ANALISE)).listarAnalise(comp);
    expect(r).toHaveLength(1); expect(r[0].protocolo).toBe('203412'); expect(r[0].status).toBe('Analisado');
  });
});
describe('listarPagamento', () => {
  it('POST -> parsePagamento', async () => {
    const r = await new KliniClient(acesso, fakeHttp(PAGTO)).listarPagamento(comp);
    expect(r).toHaveLength(1); expect(r[0].lote).toBe('24211'); expect(r[0].competencia).toBe('01/06/2026');
  });
});
```
- [ ] **Step 2: Rodar (FAIL).**
- [ ] **Step 3: Implementar** — `src/services/KliniClient.ts`:
```ts
import { HttpClient } from './HttpClient.js';
import { parseAnalise, parsePagamento, type LinhaAnalise, type LinhaPagamento } from './HtmlParser.js';
import { logger } from '../utils/logger.js';
import type { Acesso } from '../config/companies.js';
import type { Competencia } from '../config/periodos.js';

const ACAO_ANALISE = '/pls_montarTelaDemonstrativoAnalise.action?ieGeraLogAcesso=S';
const ACAO_PAGAMENTO = '/pls_montarTelaDemonstrativoPagamentoNovaTela.action?ieGeraLogAcesso=S';

export class KliniClient {
  constructor(private readonly acesso: Acesso, private readonly http: HttpClient = new HttpClient()) {}

  semear(cookies: Record<string, string>): void { this.http.setCookiesFromPairs(cookies); }

  async listarAnalise(c: Competencia, ieStatus = ''): Promise<LinhaAnalise[]> {
    const resp = await this.http.postForm(ACAO_ANALISE, {
      dtInicio: c.deData, dtFinal: c.ateData, ieStatus, IE_ITENS_MANUAIS: 'T',
    });
    const linhas = parseAnalise(resp.html);
    logger.info(`  Analise: ${linhas.length} linha(s) em ${c.deData}..${c.ateData}`);
    return linhas;
  }

  async listarPagamento(c: Competencia): Promise<LinhaPagamento[]> {
    const resp = await this.http.postForm(ACAO_PAGAMENTO, {
      dtInicio: c.deData, dtFinal: c.ateData, IE_ITENS_MANUAIS: 'T',
    });
    const linhas = parsePagamento(resp.html);
    logger.info(`  Pagamento: ${linhas.length} lote(s) em ${c.deData}..${c.ateData}`);
    return linhas;
  }
}
```
- [ ] **Step 4: Rodar (PASS).**
- [ ] **Step 5: Commit** (+ trailer).

---

### Task 6: `services/downloads.ts` — CSVs + blindagem + relatório de falhas

**Files:** Create `src/services/downloads.ts`, `src/services/__tests__/downloads.test.ts`

**Interfaces — Produces:**
```ts
interface Falha { acesso: string; prestador: string; tipo: 'analise' | 'pagamento' | 'pdf'; motivo: string; }
function escreverCsvAnalise(linhas: LinhaAnalise[], destDir: string): string;      // destDir/analise.csv
function escreverCsvPagamento(linhas: LinhaPagamento[], destDir: string): string;  // destDir/pagamento.csv
function escreverRelatorioFalhas(falhas: Falha[], destDir: string): string;        // destDir/relatorio-falhas.csv
```

- [ ] **Step 1: Teste (falhando)** — `src/services/__tests__/downloads.test.ts`:
```ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { existsSync, rmSync, readFileSync } from 'fs';
import path from 'path';
import { escreverCsvAnalise, escreverCsvPagamento, escreverRelatorioFalhas, type Falha } from '../downloads.js';

const TMP = path.join(process.cwd(), '.tmp-dl-klini');
beforeEach(() => { if (existsSync(TMP)) rmSync(TMP, { recursive:true, force:true }); });
afterEach(() => { if (existsSync(TMP)) rmSync(TMP, { recursive:true, force:true }); });

describe('escreverCsvAnalise', () => {
  it('cabecalho + linhas, escapando ;', () => {
    const f = escreverCsvAnalise([{ lote:'1', protocolo:'2', mesComp:'06/2026', tipoGuia:'A;B', vlApresentado:'10,00', vlLiberado:'9,00', status:'Analisado' }], TMP);
    const t = readFileSync(f, 'latin1');
    expect(t.split('\r\n')[0]).toBe('lote;protocolo;mesComp;tipoGuia;vlApresentado;vlLiberado;status');
    expect(t).toContain('1;2;06/2026;A B;10,00;9,00;Analisado');
  });
});
describe('escreverCsvPagamento', () => {
  it('cabecalho + linhas', () => {
    const f = escreverCsvPagamento([{ lote:'24211', competencia:'01/06/2026', periodo:'Glosas', titulo:'', dtVencimento:'14/07/2026', vlLiquido:'0,00' }], TMP);
    expect(readFileSync(f,'latin1').split('\r\n')[0]).toBe('lote;competencia;periodo;titulo;dtVencimento;vlLiquido');
  });
});
describe('escreverRelatorioFalhas', () => {
  it('cabecalho acesso;prestador;tipo;motivo', () => {
    const f = escreverRelatorioFalhas([{ acesso:'PB', prestador:'IEP', tipo:'analise', motivo:'HTTP 500' }] as Falha[], TMP);
    expect(readFileSync(f,'latin1').split('\r\n')[0]).toBe('acesso;prestador;tipo;motivo');
  });
});
```
- [ ] **Step 2: Rodar (FAIL).**
- [ ] **Step 3: Implementar** — `src/services/downloads.ts`:
```ts
import { writeFileSync, existsSync, mkdirSync } from 'fs';
import path from 'path';
import type { LinhaAnalise, LinhaPagamento } from './HtmlParser.js';

export interface Falha { acesso: string; prestador: string; tipo: 'analise' | 'pagamento' | 'pdf'; motivo: string; }
const esc = (s: string) => (s ?? '').replace(/[;\r\n]+/g, ' ').trim();
function escrever(destDir: string, nome: string, header: string, linhas: string[]): string {
  if (!existsSync(destDir)) mkdirSync(destDir, { recursive: true });
  const file = path.join(destDir, nome);
  writeFileSync(file, [header, ...linhas].join('\r\n') + '\r\n', 'latin1');
  return file;
}
export function escreverCsvAnalise(linhas: LinhaAnalise[], destDir: string): string {
  return escrever(destDir, 'analise.csv', 'lote;protocolo;mesComp;tipoGuia;vlApresentado;vlLiberado;status',
    linhas.map(l => [l.lote,l.protocolo,l.mesComp,l.tipoGuia,l.vlApresentado,l.vlLiberado,l.status].map(esc).join(';')));
}
export function escreverCsvPagamento(linhas: LinhaPagamento[], destDir: string): string {
  return escrever(destDir, 'pagamento.csv', 'lote;competencia;periodo;titulo;dtVencimento;vlLiquido',
    linhas.map(l => [l.lote,l.competencia,l.periodo,l.titulo,l.dtVencimento,l.vlLiquido].map(esc).join(';')));
}
export function escreverRelatorioFalhas(falhas: Falha[], destDir: string): string {
  return escrever(destDir, 'relatorio-falhas.csv', 'acesso;prestador;tipo;motivo',
    falhas.map(f => [f.acesso,f.prestador,f.tipo,f.motivo].map(esc).join(';')));
}
```
- [ ] **Step 4: Rodar (PASS).**
- [ ] **Step 5: Commit** (+ trailer).

---

### Task 7: `index.ts` + CLI — orquestração multi-prestador

**Files:** Create `src/index.ts`; Modify `src/utils/cli.ts`

**Interfaces — Produces:** binário `npm run dev` funcional (CSV; `--pdf` fica para a Task 8, aqui só lê a flag e avisa se ligada).

- [ ] **Step 1: Estender `cli.ts`** — adicionar:
```ts
export function getCompetenciaArgs(): { competencia?: string; de?: string; ate?: string } {
  const a = process.argv.slice(2); const g = (k: string) => { const x = a.find(v => v.startsWith(`--${k}=`)); return x ? x.split('=').slice(1).join('=') : undefined; };
  return { competencia: g('competencia'), de: g('de'), ate: g('ate') };
}
export function getFlags(): { pdf: boolean; status: string } {
  const a = process.argv.slice(2); const st = a.find(v => v.startsWith('--status='));
  return { pdf: a.includes('--pdf'), status: st ? st.split('=')[1] : '' };
}
```
- [ ] **Step 2: Escrever `index.ts`:**
```ts
import 'dotenv/config';
import path from 'path';
import { logger, logHeader, logEtapa } from './utils/logger.js';
import { getCompanyArg, getCompetenciaArgs, getFlags } from './utils/cli.js';
import { selecionarPrestador } from './utils/menu.js';
import { sanitizeForFilename } from './utils/sanitize.js';
import { config } from './config/index.js';
import { loadAcessos, getAcessoById, type Acesso } from './config/companies.js';
import { getCompetencia, slugCompetencia, type Competencia } from './config/periodos.js';
import { KliniSession } from './browser/KliniSession.js';
import { KliniClient } from './services/KliniClient.js';
import { HttpClient } from './services/HttpClient.js';
import { escreverCsvAnalise, escreverCsvPagamento, escreverRelatorioFalhas, type Falha } from './services/downloads.js';

async function acessosAlvo(acessos: Acesso[]): Promise<Acesso[]> {
  const arg = getCompanyArg();
  if (arg === '--all') return acessos;
  if (arg) { const a = getAcessoById(acessos, arg); if (!a) throw new Error(`Acesso nao encontrado: ${arg}`); return [a]; }
  if (process.stdin.isTTY) { const e = await selecionarPrestador(acessos); if (e === null) return []; if (e === '--all') return acessos; const a = getAcessoById(acessos, e); return a ? [a] : []; }
  return acessos;
}

async function processarAcesso(acesso: Acesso, c: Competencia, flags: { pdf: boolean; status: string }, falhas: Falha[]): Promise<void> {
  logHeader(`Klini — ${acesso.name} (${acesso.id})`);
  const sess = new KliniSession(acesso);
  let sessoes;
  try { logEtapa(1, 2, 'Login (browser) + prestadores'); sessoes = await sess.obterSessoes(); }
  finally { await sess.fechar(); }
  logger.info(`${sessoes.length} prestador(es): ${sessoes.map(s => s.prestadorNome).join(' | ')}`);

  logEtapa(2, 2, 'Raspando por prestador');
  for (const s of sessoes) {
    const dir = path.join(config.paths.downloads, slugCompetencia(c), sanitizeForFilename(s.prestadorNome));
    const client = new KliniClient(acesso, new HttpClient());
    client.semear(s.cookies);
    try {
      const analise = await client.listarAnalise(c, flags.status);
      const f1 = escreverCsvAnalise(analise, dir); logger.info(`  ${s.prestadorNome}: analise.csv (${analise.length}) -> ${f1}`);
    } catch (e) { falhas.push({ acesso: acesso.name, prestador: s.prestadorNome, tipo: 'analise', motivo: e instanceof Error ? e.message : String(e) }); }
    try {
      const pag = await client.listarPagamento(c);
      const f2 = escreverCsvPagamento(pag, dir); logger.info(`  ${s.prestadorNome}: pagamento.csv (${pag.length}) -> ${f2}`);
    } catch (e) { falhas.push({ acesso: acesso.name, prestador: s.prestadorNome, tipo: 'pagamento', motivo: e instanceof Error ? e.message : String(e) }); }
  }
  if (flags.pdf) logger.warn('  --pdf ainda nao implementado (Task 8): so os CSV foram gerados.');
}

async function main(): Promise<void> {
  logHeader('Recebimento Klini — Analise + Pagamento (CSV)');
  const acessos = loadAcessos();
  const alvo = await acessosAlvo(acessos);
  if (alvo.length === 0) { logger.warn('Nenhum acesso selecionado.'); return; }
  const c = getCompetencia(getCompetenciaArgs());
  const flags = getFlags();
  logger.info(`Competencia: ${c.mesIni}..${c.mesFim} (dt ${c.deData}..${c.ateData}) | ${alvo.length} acesso(s)`);
  let ok = 0, comFalha = 0; const falhas: Falha[] = [];
  for (const a of alvo) {
    try { await processarAcesso(a, c, flags, falhas); ok++; }
    catch (e) { comFalha++; logger.error(`Falha no acesso ${a.id}: ${e instanceof Error ? e.message : e}`); falhas.push({ acesso: a.name, prestador: '(login)', tipo: 'analise', motivo: e instanceof Error ? e.message : String(e) }); }
  }
  if (falhas.length > 0) { const f = escreverRelatorioFalhas(falhas, path.join(config.paths.downloads, slugCompetencia(c))); logger.warn(`${falhas.length} falha(s) — relatorio: ${f}`); }
  else logger.info('Nenhuma falha.');
  logHeader(`Fim — ${ok} acesso(s) ok, ${comFalha} com erro, ${falhas.length} falha(s)`);
  if (comFalha > 0 && ok === 0) process.exitCode = 1;
}
main().catch((e) => { logger.error(`Erro fatal: ${e instanceof Error ? e.stack : e}`); process.exitCode = 1; });
```
- [ ] **Step 3: Typecheck + suíte completa** — `tsc --noEmit` sem erros; `vitest run` verde (Tasks 2,3,5,6 + copiados).
- [ ] **Step 4: Commit** (+ trailer).

---

### Task 8: PDF opt-in (`--pdf`) — token via browser + download HTTP

**Files:** Modify `src/browser/KliniSession.ts` (capturar tokens), `src/services/KliniClient.ts` (baixar PDF HTTP), `src/index.ts` (ligar `--pdf`)

**Interfaces — Produces:**
```ts
// KliniSession: numa sessao ja logada de um prestador, gerar tokens dos PDFs na pagina.
gerarTokensPdf(page, tipo: 'pagamento'|'analise', chaves: string[]): Promise<{chave:string, url:string}[]>;
// KliniClient:
baixarPdf(url: string, destDir: string, nome: string): Promise<number>; // GET url -> valida %PDF -> destDir/pdf/{nome}.pdf
```

> **Abordagem:** com `--pdf`, o `KliniSession` mantém o browser aberto; para cada prestador, navega à `.action`, envolve `window.open` para **capturar** a URL `pls_imprimir...action?relat=<token>` disparada por `montarRelatorioDemoPag(lote,2)` / `montarRelatorioAnaliseConta(protocolo)`; devolve as URLs; o `KliniClient.baixarPdf` faz **GET HTTP** (cookies do prestador) e grava o PDF validando `%PDF`. Blindagem por item (Falha tipo `pdf`). **Detalhes exatos da chamada da função por linha confirmar no e2e** (nome/args via `docs/PORTAL-KLINI.md`).

- [ ] **Step 1: Implementar `baixarPdf` no `KliniClient`** (testável com fake):
```ts
// em KliniClient (imports fs/path no topo)
async baixarPdf(url: string, destDir: string, nome: string): Promise<number> {
  const r = await this.http.getBuffer(url);
  if (r.status !== 200 || r.buffer.length === 0 || r.buffer.slice(0,4).toString('latin1') !== '%PDF') return 0;
  const dir = path.join(destDir, 'pdf'); if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, `${nome}.pdf`), r.buffer); return 1;
}
```
- [ ] **Step 2: Teste do `baixarPdf`** — fake http retornando `%PDF...` → grava; não-PDF → 0. (`src/services/__tests__/KliniClient.pdf.test.ts`). Rodar (FAIL→PASS).
- [ ] **Step 3: Implementar `gerarTokensPdf` no `KliniSession`** (captura `window.open`), e ligar `--pdf` no `index.ts` (loop de chaves: lotes p/ pagamento, protocolos p/ análise) com blindagem por item.
- [ ] **Step 4: Typecheck + testes** (os testáveis) verdes.
- [ ] **Step 5: Commit** (+ trailer).

---

### Task 9: Validação e2e + memória

- [ ] **Step 1: Pré-req** — `companies.local.json` real (login desta conta) preenchido; `.env` `HEADLESS=false` se o login exigir janela.
- [ ] **Step 2: Rodar** — `npm run dev -- --company=<id> --competencia=06/2026`.
- [ ] **Step 3: Conferir (a garantia de "dados corretos"):** para **cada prestador** (IEP + Prontobaby):
  - `analise.csv`: nº de linhas × a tela do Demonstrativo de análise (junho/2026); **spot-check** de 2-3 linhas (protocolo, Vl apresentado, Vl liberado, status) contra o portal.
  - `pagamento.csv`: nº de lotes × a tela; spot-check Lote/Competência/Vl líquido.
  - Confirmar que os 2 prestadores geraram pastas distintas com dados distintos.
  - Se algum valor divergir, ajustar matchers/índices no `HtmlParser` e re-rodar os testes + e2e.
- [ ] **Step 4: (se `--pdf`)** validar 1 PDF de pagamento e 1 de análise abrindo o arquivo.
- [ ] **Step 5: Registrar** o resultado e2e em `docs/PORTAL-KLINI.md` (seção 6) e `MELHORIAS-OPERADORAS.md`; commit (+ trailer).

---

## Self-Review (do plano)

- **Análise CSV (núcleo):** Tasks 3 (parseAnalise, colunas confirmadas), 5 (listarAnalise), 6 (CSV), 7. ✔
- **Pagamento CSV (opção B):** Tasks 3 (parsePagamento), 5 (listarPagamento), 6 (CSV), 7. ✔
- **Multi-prestador (2 prestadores):** Tasks 3 (parsePrestadores), 4 (KliniSession.obterSessoes 1 sessão/prestador), 7 (loop + subpasta por prestador). ✔
- **Login browser:** Task 4 (campos reais nmUsuario/dsSenha/tipoUsuario=E). ✔
- **Filtro competência→dtInicio/dtFinal:** Task 2 + 5. ✔
- **PDF opt-in via browser:** Task 8. ✔
- **Blindagem + relatório + saída determinística por prestador:** Tasks 6, 7. ✔
- **Endpoints/colunas confirmados (sem hedge):** das capturas ao vivo (Task 1 / `docs/PORTAL-KLINI.md`). ✔
- **Type consistency:** `Competencia`, `LinhaAnalise`, `LinhaPagamento`, `PrestadorOpt`, `SessaoKlini`, `Falha` usados de forma consistente. `HttpClient.getCookie` já existe? (o fake usa; o real tem `hasCookie` mas **não** `getCookie` — o KliniClient não usa getCookie neste plano, então ok; remover do fake se não usado). ✔
- **Correção dos dados:** garantida pela conferência e2e (Task 9) contra a tela, por prestador. ✔
