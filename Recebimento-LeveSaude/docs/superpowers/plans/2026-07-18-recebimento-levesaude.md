# Recebimento-LeveSaude Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dado um período, baixar de todos os demonstrativos de pagamento do portal Leve Saúde (Solus), por acesso e por congênere, os 2 XMLs (Pagamento + Análise de Contas) + Excel por congênere.

**Architecture:** HTTP-puro (cookie jar + `idSessao` na URL + `csrf_token` raspado). `LeveClient` faz login → lista (`POST demonstrativos.php`) → parseia a tabela HTML em `Pagamento[]` → por `idPagamento` baixa os 2 XML. `LeveSession` (Playwright headless) é fallback só pra semear a sessão se o login HTTP-puro for barrado. Orquestração multi-acesso × congênere em `index.ts`.

**Tech Stack:** TypeScript (ESM), tsx, vitest, playwright (fallback), xlsx (SheetJS), Node 18+ `fetch`/`undici`.

## Global Constraints

- Diretório do projeto: `AUTOMACAO - ALEEVIA THIAGAO/Recebimento-LeveSaude/`. Todos os caminhos abaixo são relativos a ele.
- Base URL do portal: `https://web.solus.levesaude.com.br` (prestador em `/prestador/`).
- Filtro de período: **Data do pagamento** → `tipoPesquisa=V`.
- Datas no portal: **DD/MM/AAAA**. Datas de pasta: **DD-MM-AAAA**.
- Encoding das respostas: **latin1** (ISO-8859-1) — portal PHP legado.
- **Nunca** contornar captcha/anti-bot (não há captcha; login é usuário+senha).
- Nomes de arquivo/pasta **determinísticos, sem timestamp** — re-rodar sobrescreve, nada é apagado.
- Segredos gitignored: `companies.local.json`, `.env`, `.session.*.json`, `downloads/`, `samples/`, `screenshots/`, `node_modules/`.
- Commits terminam com: `Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>`.
- Comandos: dev `npm run dev`; typecheck `node node_modules/typescript/bin/tsc --noEmit`; testes `node node_modules/vitest/vitest.mjs run`.
- Referência de engenharia reversa: `docs/superpowers/specs/2026-07-18-recebimento-levesaude-design.md`.

---

### Task 1: Scaffold do projeto

**Files:**
- Create: `package.json`, `tsconfig.json`, `vitest.config.ts`, `.gitignore`, `.env.example`, `companies.local.example.json`
- Create: `src/utils/logger.ts`, `src/utils/sanitize.ts`, `src/utils/retry.ts`, `src/utils/cli.ts`, `src/config/index.ts`
- Create: `src/utils/__tests__/sanitize.test.ts`

**Interfaces:**
- Produces: `logger` (winston-like: `.info/.warn/.error/.debug`), `logHeader(s)`, `logEtapa(n,total,s)`, `logSuccess(s)`; `sanitizeForFilename(s: string): string`; `config.paths.downloads: string`; `getCompanyArg(): string|undefined`, `getPeriodoArgs(): {inicio?:string; fim?:string}`.

- [ ] **Step 1: Copiar a base do Recebimento-Assim**

Copie estes arquivos de `../Recebimento-Assim/` (mesma pasta AUTOMACAO), preservando conteúdo:
- `tsconfig.json`, `vitest.config.ts`, `.gitignore`
- `src/utils/logger.ts`, `src/utils/sanitize.ts`, `src/utils/retry.ts`
- `src/config/index.ts`

Se algum não existir na origem, crie conforme os passos seguintes.

- [ ] **Step 2: Escrever `package.json`**

```json
{
  "name": "recebimento-levesaude",
  "version": "1.0.0",
  "description": "Bot de recebimento dos Demonstrativos de Pagamento e Analise de Contas do portal Leve Saude (Solus), por periodo",
  "type": "module",
  "main": "dist/index.js",
  "scripts": {
    "start": "node dist/index.js",
    "dev": "tsx src/index.ts",
    "build": "tsc",
    "test": "vitest",
    "test:run": "vitest run",
    "lint": "eslint src --ext .ts"
  },
  "license": "ISC",
  "dependencies": {
    "dotenv": "^17.2.3",
    "playwright": "^1.40.1",
    "winston": "^3.11.0",
    "xlsx": "^0.18.5"
  },
  "devDependencies": {
    "@types/node": "^25.0.3",
    "tsx": "^4.7.0",
    "typescript": "^5.3.3",
    "vitest": "^4.0.16"
  }
}
```

- [ ] **Step 3: Escrever `.gitignore`**

```
node_modules/
dist/
companies.local.json
.env
.session.*.json
downloads/
samples/
screenshots/
*.log
```

- [ ] **Step 4: Escrever `.env.example`**

```
# Periodo a baixar (DD/MM/AAAA ou AAAA-MM-DD). Filtro = Data do pagamento.
# PERIODO_INICIAL=01/06/2026
# PERIODO_FINAL=30/06/2026

# HEADLESS=false  # so p/ depurar o fallback de login via browser
LOG_LEVEL=info
```

- [ ] **Step 5: Escrever `companies.local.example.json`**

```json
[
  { "id": "prontobaby", "name": "PRONTOBABY HOSPITAL DA CRIANCA LTDA", "usuario": "SEU_USUARIO", "senha": "SUA_SENHA" }
]
```

- [ ] **Step 6: Garantir `src/config/index.ts` com `config.paths.downloads`**

Se não veio do copy, crie:

```ts
import path from 'path';

export const config = {
  paths: {
    downloads: path.join(process.cwd(), 'downloads'),
  },
};
```

- [ ] **Step 7: Escrever `src/utils/cli.ts`**

```ts
/** Lê args de linha de comando: --company=<id> | --all, --inicio=..., --fim=... */
export function getCompanyArg(): string | undefined {
  const args = process.argv.slice(2);
  if (args.includes('--all')) return '--all';
  const c = args.find((a) => a.startsWith('--company='));
  return c ? c.split('=')[1] : undefined;
}

export function getPeriodoArgs(): { inicio?: string; fim?: string } {
  const args = process.argv.slice(2);
  const get = (k: string) => {
    const a = args.find((x) => x.startsWith(`--${k}=`));
    return a ? a.split('=').slice(1).join('=') : undefined;
  };
  return { inicio: get('inicio'), fim: get('fim') };
}
```

- [ ] **Step 8: Escrever o teste de sanitize** (`src/utils/__tests__/sanitize.test.ts`)

```ts
import { describe, it, expect } from 'vitest';
import { sanitizeForFilename } from '../sanitize.js';

describe('sanitizeForFilename', () => {
  it('remove barras e caracteres proibidos', () => {
    expect(sanitizeForFilename('A/B:C*?')).not.toMatch(/[/\\:*?]/);
  });
  it('remove ponto/espaco no final (Windows)', () => {
    expect(sanitizeForFilename('LIFE EMPRESARIAL. ')).not.toMatch(/[. ]$/);
  });
});
```

Se `sanitize.ts` não veio do copy, crie:

```ts
export function sanitizeForFilename(nome: string): string {
  return nome
    .replace(/[/\\:*?"<>|]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '') || 'sem-nome';
}
```

- [ ] **Step 9: Instalar e rodar**

Run: `npm install && npm install -D vitest typescript tsx && node node_modules/vitest/vitest.mjs run`
Expected: os testes de sanitize PASSAM; `node node_modules/typescript/bin/tsc --noEmit` sem erros.

- [ ] **Step 10: Commit**

```bash
git add "AUTOMACAO - ALEEVIA THIAGAO/Recebimento-LeveSaude"
git commit -m "Recebimento-LeveSaude: scaffold (base Assim, utils, config)"
```

---

### Task 2: Config de acessos (`companies.ts`)

**Files:**
- Create: `src/config/companies.ts`
- Test: `src/config/__tests__/companies.test.ts`

**Interfaces:**
- Produces: `interface Acesso { id: string; name: string; usuario: string; senha: string }`; `loadAcessos(filePath?: string): Acesso[]`; `getAcessoById(acessos: Acesso[], id: string): Acesso | null`.

- [ ] **Step 1: Escrever o teste** (`src/config/__tests__/companies.test.ts`)

```ts
import { describe, it, expect } from 'vitest';
import { writeFileSync, mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { loadAcessos, getAcessoById } from '../companies.js';

function tmpFile(content: unknown): string {
  const dir = mkdtempSync(join(tmpdir(), 'leve-'));
  const f = join(dir, 'companies.local.json');
  writeFileSync(f, JSON.stringify(content));
  return f;
}

describe('loadAcessos', () => {
  it('lê um array de acessos e deriva id do usuario quando ausente', () => {
    const f = tmpFile([{ name: 'PRONTOBABY', usuario: 'prontobaby', senha: 'x' }]);
    const acessos = loadAcessos(f);
    expect(acessos).toHaveLength(1);
    expect(acessos[0].id).toBe('prontobaby');
  });

  it('ignora acesso sem usuario/senha e desambigua ids repetidos', () => {
    const f = tmpFile([
      { id: 'a', name: 'X', usuario: 'u', senha: 's' },
      { id: 'a', name: 'Y', usuario: 'u2', senha: 's2' },
      { name: 'sem', usuario: '', senha: '' },
    ]);
    const acessos = loadAcessos(f);
    expect(acessos.map((a) => a.id)).toEqual(['a', 'a-2']);
  });

  it('getAcessoById é case-insensitive', () => {
    const f = tmpFile([{ id: 'PB', name: 'X', usuario: 'u', senha: 's' }]);
    const acessos = loadAcessos(f);
    expect(getAcessoById(acessos, 'pb')?.id).toBe('pb');
  });
});
```

- [ ] **Step 2: Rodar o teste (falha)**

Run: `node node_modules/vitest/vitest.mjs run src/config/__tests__/companies.test.ts`
Expected: FAIL (módulo `../companies.js` não existe).

- [ ] **Step 3: Implementar `src/config/companies.ts`**

```ts
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { logger } from '../utils/logger.js';

/** Acesso ao portal Leve Saude (Solus). Login = usuario + senha do prestador. */
export interface Acesso {
  id: string;
  name: string;
  usuario: string;
  senha: string;
}

export const COMPANIES_FILE = join(process.cwd(), 'companies.local.json');

function derivarId(usuario: string, name: string): string {
  const base = (usuario || name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return base || 'acesso';
}

export function loadAcessos(filePath: string = COMPANIES_FILE): Acesso[] {
  if (!existsSync(filePath)) {
    throw new Error(
      `Arquivo de credenciais nao encontrado: ${filePath}\n` +
        `Crie-o a partir de companies.local.example.json e preencha usuario + senha.`
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(filePath, 'utf-8'));
  } catch (e) {
    throw new Error(`Falha ao ler ${filePath}: ${e instanceof Error ? e.message : e}`);
  }
  const arr = (Array.isArray(parsed) ? parsed : [parsed]) as Array<Partial<Acesso>>;
  const out: Acesso[] = [];
  const ids = new Set<string>();
  arr.forEach((raw, i) => {
    if (!raw || !raw.usuario || !raw.senha) {
      logger.warn(`Acesso #${i + 1} sem usuario/senha — ignorado.`);
      return;
    }
    let id = raw.id ? String(raw.id).toLowerCase() : derivarId(String(raw.usuario), String(raw.name || ''));
    if (ids.has(id)) id = `${id}-${i + 1}`;
    ids.add(id);
    out.push({ id, name: String(raw.name || raw.usuario), usuario: String(raw.usuario), senha: String(raw.senha) });
  });
  if (out.length === 0) throw new Error(`${filePath} nao tem nenhum acesso valido (usuario + senha).`);
  logger.info(`Acessos Leve Saude carregados: ${out.length} (${out.map((a) => a.id).join(', ')})`);
  return out;
}

export function getAcessoById(acessos: Acesso[], id: string): Acesso | null {
  return acessos.find((a) => a.id === id.toLowerCase()) || null;
}
```

- [ ] **Step 4: Rodar o teste (passa)**

Run: `node node_modules/vitest/vitest.mjs run src/config/__tests__/companies.test.ts`
Expected: PASS (3 testes).

- [ ] **Step 5: Commit**

```bash
git add "AUTOMACAO - ALEEVIA THIAGAO/Recebimento-LeveSaude/src/config"
git commit -m "Recebimento-LeveSaude: config de acessos (array multi-empresa)"
```

---

### Task 3: Período por data (`periodos.ts`)

**Files:**
- Create: `src/config/periodos.ts`
- Test: `src/config/__tests__/periodos.test.ts`

**Interfaces:**
- Produces: `normalizarData(v: string): string | null` (→ `DD/MM/AAAA`); `getPeriodo(cli?: {inicio?:string; fim?:string}): { dtInicial: string; dtFinal: string }` (ambos `DD/MM/AAAA`); `slugPeriodo(dtInicial: string, dtFinal: string): string` (→ `DD-MM-AAAA_a_DD-MM-AAAA`).

- [ ] **Step 1: Escrever o teste** (`src/config/__tests__/periodos.test.ts`)

```ts
import { describe, it, expect, beforeEach } from 'vitest';
import { normalizarData, getPeriodo, slugPeriodo } from '../periodos.js';

describe('normalizarData', () => {
  it('aceita DD/MM/AAAA', () => expect(normalizarData('01/06/2026')).toBe('01/06/2026'));
  it('converte AAAA-MM-DD para DD/MM/AAAA', () => expect(normalizarData('2026-06-30')).toBe('30/06/2026'));
  it('rejeita lixo', () => expect(normalizarData('xx')).toBeNull());
});

describe('getPeriodo', () => {
  beforeEach(() => { delete process.env.PERIODO_INICIAL; delete process.env.PERIODO_FINAL; });
  it('CLI tem prioridade', () => {
    const p = getPeriodo({ inicio: '01/06/2026', fim: '30/06/2026' });
    expect(p).toEqual({ dtInicial: '01/06/2026', dtFinal: '30/06/2026' });
  });
  it('cai no .env quando sem CLI', () => {
    process.env.PERIODO_INICIAL = '2026-01-01';
    process.env.PERIODO_FINAL = '2026-01-31';
    expect(getPeriodo()).toEqual({ dtInicial: '01/01/2026', dtFinal: '31/01/2026' });
  });
});

describe('slugPeriodo', () => {
  it('troca barras por hifen', () => {
    expect(slugPeriodo('01/06/2026', '30/06/2026')).toBe('01-06-2026_a_30-06-2026');
  });
});
```

- [ ] **Step 2: Rodar o teste (falha)**

Run: `node node_modules/vitest/vitest.mjs run src/config/__tests__/periodos.test.ts`
Expected: FAIL (módulo não existe).

- [ ] **Step 3: Implementar `src/config/periodos.ts`**

```ts
import 'dotenv/config';

/** Normaliza 'DD/MM/AAAA' ou 'AAAA-MM-DD' para 'DD/MM/AAAA'. null se invalido. */
export function normalizarData(v: string): string | null {
  const s = (v || '').trim();
  let m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/); // DD/MM/AAAA
  if (m) return `${m[1]}/${m[2]}/${m[3]}`;
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/); // AAAA-MM-DD
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return null;
}

function ddmmaaaa(d: Date): string {
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

/** Periodo em DD/MM/AAAA. Prioridade: CLI > .env (PERIODO_INICIAL/FINAL) > ultimos 30 dias. */
export function getPeriodo(cli?: { inicio?: string; fim?: string }): { dtInicial: string; dtFinal: string } {
  const ci = cli?.inicio ? normalizarData(cli.inicio) : null;
  const cf = cli?.fim ? normalizarData(cli.fim) : null;
  if (ci && cf) return { dtInicial: ci, dtFinal: cf };

  const ei = process.env.PERIODO_INICIAL ? normalizarData(process.env.PERIODO_INICIAL) : null;
  const ef = process.env.PERIODO_FINAL ? normalizarData(process.env.PERIODO_FINAL) : null;
  if (ei && ef) return { dtInicial: ei, dtFinal: ef };

  const hoje = new Date();
  const trintaDiasAtras = new Date(hoje.getTime() - 30 * 24 * 60 * 60 * 1000);
  return { dtInicial: ddmmaaaa(trintaDiasAtras), dtFinal: ddmmaaaa(hoje) };
}

/** 'DD/MM/AAAA','DD/MM/AAAA' -> 'DD-MM-AAAA_a_DD-MM-AAAA' (nome de pasta). */
export function slugPeriodo(dtInicial: string, dtFinal: string): string {
  const s = (d: string) => d.replace(/\//g, '-');
  return `${s(dtInicial)}_a_${s(dtFinal)}`;
}
```

- [ ] **Step 4: Rodar o teste (passa)**

Run: `node node_modules/vitest/vitest.mjs run src/config/__tests__/periodos.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add "AUTOMACAO - ALEEVIA THIAGAO/Recebimento-LeveSaude/src/config"
git commit -m "Recebimento-LeveSaude: periodo por data (DD/MM/AAAA, CLI>env>30d)"
```

---

### Task 4: Cliente HTTP com cookie jar (`HttpClient.ts`)

**Files:**
- Create: `src/services/HttpClient.ts`
- Test: `src/services/__tests__/HttpClient.test.ts`

**Interfaces:**
- Produces:
  - `interface HttpResponse { status: number; url: string; html: string }`
  - `class HttpClient` com `constructor(baseUrl?: string)`, `get(url): Promise<HttpResponse>`, `postForm(url, fields: Record<string,string>, rawBody?: string): Promise<HttpResponse>`, `getBuffer(url): Promise<{status:number; buffer:Buffer}>`, `postFormBuffer(url, fields: Record<string,string>): Promise<{status:number; buffer:Buffer}>`, `setCookiesFromPairs(pairs: Record<string,string>): void`, `hasCookie(name): boolean`.
  - Funções puras exportadas para teste: `parseSetCookiePair(setCookie: string): [string,string] | null`, `buildCookieHeader(cookies: Map<string,string>): string`.

- [ ] **Step 1: Escrever o teste** (`src/services/__tests__/HttpClient.test.ts`)

```ts
import { describe, it, expect } from 'vitest';
import { parseSetCookiePair, buildCookieHeader } from '../HttpClient.js';

describe('parseSetCookiePair', () => {
  it('extrai nome=valor ignorando atributos', () => {
    expect(parseSetCookiePair('PHPSESSID=abc123; path=/; HttpOnly')).toEqual(['PHPSESSID', 'abc123']);
  });
  it('retorna null se sem =', () => {
    expect(parseSetCookiePair('Secure')).toBeNull();
  });
});

describe('buildCookieHeader', () => {
  it('junta pares com "; "', () => {
    const m = new Map([['A', '1'], ['B', '2']]);
    expect(buildCookieHeader(m)).toBe('A=1; B=2');
  });
});
```

- [ ] **Step 2: Rodar o teste (falha)**

Run: `node node_modules/vitest/vitest.mjs run src/services/__tests__/HttpClient.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementar `src/services/HttpClient.ts`**

Adaptação do `ApiClient` do Assim (mesma lógica de redirect manual + captura de Set-Cookie por hop + latin1), com helpers puros exportados e um método p/ semear cookies (usado pelo fallback browser).

```ts
import { logger } from '../utils/logger.js';

export interface HttpResponse {
  status: number;
  url: string;
  html: string;
}

/** Extrai [nome,valor] de um header Set-Cookie (ignora atributos). null se invalido. */
export function parseSetCookiePair(setCookie: string): [string, string] | null {
  const first = setCookie.split(';')[0];
  const eq = first.indexOf('=');
  if (eq <= 0) return null;
  return [first.slice(0, eq).trim(), first.slice(eq + 1).trim()];
}

/** Monta o header Cookie a partir do jar. */
export function buildCookieHeader(cookies: Map<string, string>): string {
  return [...cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
}

/**
 * Cliente HTTP puro para o portal Leve Saude (Solus, PHP).
 * - Cookie jar proprio (sessao = PHPSESSID + idSessao na URL).
 * - Segue redirects MANUALMENTE p/ capturar Set-Cookie em cada hop.
 * - Retry com backoff em 5xx / erro de conexao.
 * - Decodifica respostas em latin1 (portal legado).
 */
export class HttpClient {
  private cookies = new Map<string, string>();
  private readonly userAgent =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36';

  constructor(private readonly baseUrl = 'https://web.solus.levesaude.com.br') {}

  /** Semeia cookies (ex.: vindos do fallback browser). */
  setCookiesFromPairs(pairs: Record<string, string>): void {
    for (const [k, v] of Object.entries(pairs)) this.cookies.set(k, v);
  }

  hasCookie(name: string): boolean {
    return this.cookies.has(name);
  }

  private captureSetCookie(res: Response): void {
    const list = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
    for (const c of list) {
      const pair = parseSetCookiePair(c);
      if (pair) this.cookies.set(pair[0], pair[1]);
    }
  }

  private headers(extra: Record<string, string> = {}): Record<string, string> {
    const h: Record<string, string> = {
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8',
      'User-Agent': this.userAgent,
      ...extra,
    };
    const ck = buildCookieHeader(this.cookies);
    if (ck) h.Cookie = ck;
    return h;
  }

  private abs(url: string): string {
    return url.startsWith('http') ? url : `${this.baseUrl}${url.startsWith('/') ? '' : '/'}${url}`;
  }

  private async doRequest(
    url: string,
    method: 'GET' | 'POST',
    body: string | undefined,
    extraHeaders: Record<string, string>,
    maxRedirects = 6
  ): Promise<{ status: number; url: string; body: Uint8Array }> {
    let currentUrl = this.abs(url);
    let curMethod = method;
    let curBody = body;
    let curHeaders = extraHeaders;

    for (let hop = 0; hop <= maxRedirects; hop++) {
      const res = await fetch(currentUrl, {
        method: curMethod,
        body: curMethod === 'POST' ? curBody : undefined,
        headers: this.headers(curHeaders),
        redirect: 'manual',
      });
      this.captureSetCookie(res);

      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc) return { status: res.status, url: currentUrl, body: new Uint8Array(await res.arrayBuffer()) };
        currentUrl = new URL(loc, currentUrl).toString();
        curMethod = 'GET';
        curBody = undefined;
        curHeaders = {};
        continue;
      }
      return { status: res.status, url: currentUrl, body: new Uint8Array(await res.arrayBuffer()) };
    }
    throw new Error(`Muitos redirects para ${url}`);
  }

  private async withRetry<T>(label: string, fn: () => Promise<{ status: number } & T>, max = 4, delay = 2000): Promise<{ status: number } & T> {
    let lastError: unknown;
    for (let attempt = 1; attempt <= max; attempt++) {
      try {
        const res = await fn();
        if (res.status >= 500 && attempt < max) {
          logger.warn(`${label}: HTTP ${res.status}, tentativa ${attempt}/${max}. Aguardando ${delay}ms...`);
          await new Promise((r) => setTimeout(r, delay));
          delay = Math.min(delay * 2, 20000);
          continue;
        }
        return res;
      } catch (error) {
        lastError = error;
        if (attempt < max) {
          logger.warn(`${label}: erro de conexao (${error instanceof Error ? error.message : error}), tentativa ${attempt}/${max}.`);
          await new Promise((r) => setTimeout(r, delay));
          delay = Math.min(delay * 2, 20000);
          continue;
        }
      }
    }
    throw lastError instanceof Error ? lastError : new Error(`${label} falhou`);
  }

  async get(url: string): Promise<HttpResponse> {
    const res = await this.withRetry(`GET ${url}`, () => this.doRequest(url, 'GET', undefined, {}));
    return { status: res.status, url: res.url, html: new TextDecoder('latin1').decode(res.body) };
  }

  async postForm(url: string, fields: Record<string, string>, rawBody?: string): Promise<HttpResponse> {
    const body = rawBody ?? new URLSearchParams(fields).toString();
    const res = await this.withRetry(`POST ${url}`, () =>
      this.doRequest(url, 'POST', body, {
        'Content-Type': 'application/x-www-form-urlencoded',
        Origin: this.baseUrl,
        Referer: `${this.baseUrl}/prestador/demonstrativos.php`,
      })
    );
    return { status: res.status, url: res.url, html: new TextDecoder('latin1').decode(res.body) };
  }

  async getBuffer(url: string): Promise<{ status: number; buffer: Buffer }> {
    const res = await this.withRetry(`GET(bin) ${url}`, () => this.doRequest(url, 'GET', undefined, {}));
    return { status: res.status, buffer: Buffer.from(res.body) };
  }

  /** POST que devolve bytes (download de arquivo). */
  async postFormBuffer(url: string, fields: Record<string, string>): Promise<{ status: number; buffer: Buffer }> {
    const body = new URLSearchParams(fields).toString();
    const res = await this.withRetry(`POST(bin) ${url}`, () =>
      this.doRequest(url, 'POST', body, {
        'Content-Type': 'application/x-www-form-urlencoded',
        Origin: this.baseUrl,
        Referer: `${this.baseUrl}/prestador/demonstrativos.php`,
      })
    );
    return { status: res.status, buffer: Buffer.from(res.body) };
  }
}
```

- [ ] **Step 4: Rodar o teste (passa)**

Run: `node node_modules/vitest/vitest.mjs run src/services/__tests__/HttpClient.test.ts`
Expected: PASS (3 testes).

- [ ] **Step 5: Commit**

```bash
git add "AUTOMACAO - ALEEVIA THIAGAO/Recebimento-LeveSaude/src/services/HttpClient.ts" "AUTOMACAO - ALEEVIA THIAGAO/Recebimento-LeveSaude/src/services/__tests__/HttpClient.test.ts"
git commit -m "Recebimento-LeveSaude: HttpClient com cookie jar + retry (base Assim)"
```

---

### Task 5: Parser do HTML do Solus (`HtmlParser.ts`)

**Files:**
- Create: `src/services/HtmlParser.ts`
- Test: `src/services/__tests__/HtmlParser.test.ts`

**Interfaces:**
- Produces:
  - `interface ParsedForm { action: string; fields: Record<string,string> }`
  - `interface CongenereOpt { nome: string; value: string }`
  - `interface Pagamento { idPagamento: string; vencimento: string; lote: string; credito: string; debito: string; glosas: string; liquido: string; dataPagamento: string }`
  - `parseForm(html: string, formNameOrId: string): ParsedForm | null`
  - `parseCsrfToken(html: string): string | null`
  - `parseCongeneres(html: string): CongenereOpt[]`
  - `parsePagamentos(html: string): Pagamento[]`

- [ ] **Step 1: Escrever o teste** (`src/services/__tests__/HtmlParser.test.ts`)

O fixture reproduz a estrutura **confirmada ao vivo**: `<select name=congenere>` com options `value`, um form com `csrf_token` hidden, e linhas com os `onclick` `demonstrativoPgtoXML('<id>')` (a assinatura foi verificada no portal).

```ts
import { describe, it, expect } from 'vitest';
import { parseForm, parseCsrfToken, parseCongeneres, parsePagamentos } from '../HtmlParser.js';

const HTML = `
<form id="form1" name="form1" method="post" action="demonstrativos.php">
  <input type="hidden" name="csrf_token" value="abcdef0123456789abcdef0123456789">
  <input type="hidden" name="SubForm" value="1">
  <select name="congenere">
    <option value="">Todas as congêneres</option>
    <option value="50242644">CLIN - SIND DOS TRABALHADORES</option>
    <option value="1">LEVE SAUDE OPERADORA</option>
  </select>
</form>
<table>
  <tr>
    <td><input type="checkbox"></td>
    <td>22/06/2026</td><td>11701</td><td>PRONTOBABY</td>
    <td>1.271.036,77</td><td>0,00</td><td>320.861,63</td><td>750.175,14</td>
    <td>19/06/2026</td>
    <td><a href="#" onclick="demonstrativoPgtoXML('383521165');" title="Demonstrativo de pagamento XML"></a>
        <a href="#" onclick="demonstrativoXML('383521165');" title="Demonstrativo Analise de Contas XML"></a></td>
  </tr>
  <tr>
    <td><input type="checkbox"></td>
    <td>15/06/2026</td><td>183263</td><td>PRONTOBABY</td>
    <td>97.654,81</td><td>0,00</td><td>0,00</td><td>97.654,81</td>
    <td>11/06/2026</td>
    <td><a href="#" onclick="demonstrativoPgtoXML('383520999');" title="Demonstrativo de pagamento XML"></a></td>
  </tr>
</table>`;

describe('parseCsrfToken', () => {
  it('lê o csrf_token', () => {
    expect(parseCsrfToken(HTML)).toBe('abcdef0123456789abcdef0123456789');
  });
});

describe('parseCongeneres', () => {
  it('lê as options com value (ignora "Todas")', () => {
    const c = parseCongeneres(HTML);
    expect(c).toEqual([
      { value: '50242644', nome: 'CLIN - SIND DOS TRABALHADORES' },
      { value: '1', nome: 'LEVE SAUDE OPERADORA' },
    ]);
  });
});

describe('parsePagamentos', () => {
  it('extrai um Pagamento por idPagamento (dedup por linha)', () => {
    const p = parsePagamentos(HTML);
    expect(p.map((x) => x.idPagamento)).toEqual(['383521165', '383520999']);
    expect(p[0].vencimento).toBe('22/06/2026');
    expect(p[0].liquido).toBe('750.175,14');
    expect(p[0].dataPagamento).toBe('19/06/2026');
  });
});

describe('parseForm', () => {
  it('extrai action e campos hidden', () => {
    const f = parseForm(HTML, 'form1');
    expect(f?.action).toBe('demonstrativos.php');
    expect(f?.fields.csrf_token).toBe('abcdef0123456789abcdef0123456789');
    expect(f?.fields.SubForm).toBe('1');
  });
});
```

- [ ] **Step 2: Rodar o teste (falha)**

Run: `node node_modules/vitest/vitest.mjs run src/services/__tests__/HtmlParser.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementar `src/services/HtmlParser.ts`**

`parseForm` é portado do `utils/html.ts` do Assim (aceita name com/sem aspas, e casa também por `id`). Os demais são novos.

```ts
export interface ParsedForm {
  action: string;
  fields: Record<string, string>;
}
export interface CongenereOpt {
  nome: string;
  value: string;
}
export interface Pagamento {
  idPagamento: string;
  vencimento: string;
  lote: string;
  credito: string;
  debito: string;
  glosas: string;
  liquido: string;
  dataPagamento: string;
}

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
    .replace(/&(?:eacute|Eacute);/g, 'e').replace(/&(?:ecirc);/g, 'e');
}
function attr(tag: string, name: string): string | undefined {
  const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return m ? decodeEntities(m[1] ?? m[2] ?? m[3] ?? '') : undefined;
}

/** Extrai um form por name OU id, com inputs hidden/text/etc (name->value). */
export function parseForm(html: string, formNameOrId: string): ParsedForm | null {
  const esc = formNameOrId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const openRe = new RegExp(
    `<form\\b[^>]*\\b(?:name|id)\\s*=\\s*(?:"${esc}"|'${esc}'|${esc}(?=[\\s/>]))[^>]*>`,
    'i'
  );
  const open = html.match(openRe);
  if (!open || open.index === undefined) return null;
  const start = open.index + open[0].length;
  const closeIdx = html.indexOf('</form', start);
  const block = closeIdx >= 0 ? html.slice(start, closeIdx) : html.slice(start);
  const action = attr(open[0], 'action') || '';
  const fields: Record<string, string> = {};
  const inputRe = /<input\b[^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = inputRe.exec(block)) !== null) {
    const name = attr(m[0], 'name');
    if (!name) continue;
    const type = (attr(m[0], 'type') || 'text').toLowerCase();
    if (type === 'checkbox' || type === 'radio') {
      if (/\bchecked\b/i.test(m[0])) fields[name] = attr(m[0], 'value') || 'on';
      continue;
    }
    fields[name] = attr(m[0], 'value') || '';
  }
  return { action, fields };
}

/** Le o valor do hidden csrf_token (primeiro que aparecer). */
export function parseCsrfToken(html: string): string | null {
  const m = html.match(/name\s*=\s*["']?csrf_token["']?[^>]*\bvalue\s*=\s*["']([^"']+)["']/i)
    || html.match(/\bvalue\s*=\s*["']([^"']+)["'][^>]*name\s*=\s*["']?csrf_token/i);
  return m ? m[1] : null;
}

/** Le as congeneres do <select name=congenere> (ignora a option sem value = "Todas"). */
export function parseCongeneres(html: string): CongenereOpt[] {
  const sel = html.match(/<select\b[^>]*\bname\s*=\s*["']?congenere["']?[^>]*>([\s\S]*?)<\/select>/i);
  if (!sel) return [];
  const out: CongenereOpt[] = [];
  const optRe = /<option\b[^>]*\bvalue\s*=\s*["']([^"']*)["'][^>]*>([\s\S]*?)<\/option>/gi;
  let m: RegExpExecArray | null;
  while ((m = optRe.exec(sel[1])) !== null) {
    const value = m[1].trim();
    if (!value) continue; // "Todas as congeneres"
    out.push({ value, nome: decodeEntities(m[2].replace(/<[^>]*>/g, '').trim()) });
  }
  return out;
}

/**
 * Extrai um Pagamento por linha da tabela. A ancora e o onclick
 * demonstrativoPgtoXML('<id>') (assinatura confirmada ao vivo). As colunas de
 * texto sao lidas das <td> da MESMA linha (<tr>) que contem esse onclick.
 * dedupe por idPagamento.
 */
export function parsePagamentos(html: string): Pagamento[] {
  const out: Pagamento[] = [];
  const vistos = new Set<string>();
  const rowRe = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  let row: RegExpExecArray | null;
  while ((row = rowRe.exec(html)) !== null) {
    const rowHtml = row[1];
    const idM = rowHtml.match(/demonstrativoPgtoXML\(\s*['"](\d+)['"]/);
    if (!idM) continue;
    const idPagamento = idM[1];
    if (vistos.has(idPagamento)) continue;
    vistos.add(idPagamento);
    const cells = [...rowHtml.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((c) =>
      decodeEntities(c[1].replace(/<[^>]*>/g, '').trim())
    );
    // Ordem confirmada: [check], Vencimento, Lote, Referencia, Credito, Debito, Glosas, Liquido, DataPagamento, [acoes]
    out.push({
      idPagamento,
      vencimento: cells[1] || '',
      lote: cells[2] || '',
      credito: cells[4] || '',
      debito: cells[5] || '',
      glosas: cells[6] || '',
      liquido: cells[7] || '',
      dataPagamento: cells[8] || '',
    });
  }
  return out;
}
```

- [ ] **Step 4: Rodar o teste (passa)**

Run: `node node_modules/vitest/vitest.mjs run src/services/__tests__/HtmlParser.test.ts`
Expected: PASS (4 blocos).

> **Nota de validação e2e (não bloqueia esta task):** os índices de coluna em `parsePagamentos` (`cells[1]`, `cells[4]`, …) foram derivados da estrutura observada ao vivo. Na Task 7 (listagem real) confira contra o HTML de verdade e ajuste os índices se o portal inserir/remover uma `<td>`. Salve 1 amostra real em `samples/demonstrativos-<periodo>.html` (gitignored) para referência.

- [ ] **Step 5: Commit**

```bash
git add "AUTOMACAO - ALEEVIA THIAGAO/Recebimento-LeveSaude/src/services/HtmlParser.ts" "AUTOMACAO - ALEEVIA THIAGAO/Recebimento-LeveSaude/src/services/__tests__/HtmlParser.test.ts"
git commit -m "Recebimento-LeveSaude: parser do HTML Solus (form/csrf/congeneres/pagamentos)"
```

---

### Task 6: LeveClient — login HTTP-puro (+ investigação do endpoint)

**Files:**
- Create: `src/services/LeveClient.ts`
- Test: `src/services/__tests__/LeveClient.login.test.ts`

**Interfaces:**
- Consumes: `HttpClient`, `parseForm`, `parseCsrfToken` (Task 4/5); `Acesso` (Task 2).
- Produces:
  - `class LeveClient` com `constructor(acesso: Acesso, http?: HttpClient)`, `login(): Promise<void>` (após sucesso: `this.idSessao` e `this.csrf` preenchidos), getters `idSessao: string`, `csrf: string`.
  - Método estático puro `extrairIdSessao(url: string): string | null`.

- [ ] **Step 1: INVESTIGAÇÃO ao vivo — capturar o request de login**

Esta é a única incógnita do projeto (o botão "Entrar" é `type=button` via JS). Antes de implementar, capture o request real (quem executa o plano deve ter o portal aberto ou pedir ao usuário):

1. Abra `https://web.solus.levesaude.com.br/prestador/index.php` com o DevTools → Network.
2. Faça login (o usuário digita as credenciais).
3. Anote do POST de login: **URL/action** (ex.: `index.php` ou `login.php`), os **nomes dos campos** (usuário, senha) e quaisquer hidden (`csrf_token`, `SubForm`). A resposta redireciona para `principal.php?idSessao=<hex>`.

Preencha estas 3 constantes no topo do `LeveClient.ts` com o que capturar:
- `LOGIN_ACTION` (path do POST de login)
- `CAMPO_USUARIO`, `CAMPO_SENHA` (names dos inputs)

Se o login exigir JS não-replicável, PARE e vá para a Task 9 (fallback browser) — o resto do LeveClient (Tasks 7-8) funciona igual com a sessão semeada.

- [ ] **Step 2: Escrever o teste** (`src/services/__tests__/LeveClient.login.test.ts`)

Testa a parte pura (`extrairIdSessao`) — o login em si é validado e2e.

```ts
import { describe, it, expect } from 'vitest';
import { LeveClient } from '../LeveClient.js';

describe('LeveClient.extrairIdSessao', () => {
  it('pega o idSessao da URL pos-login', () => {
    expect(LeveClient.extrairIdSessao('https://web.solus.levesaude.com.br/prestador/principal.php?idSessao=58bb78da398c6dba70baaabc203b7cd7')).toBe('58bb78da398c6dba70baaabc203b7cd7');
  });
  it('retorna null se ausente', () => {
    expect(LeveClient.extrairIdSessao('https://x/prestador/index.php?erro=-1')).toBeNull();
  });
});
```

- [ ] **Step 3: Rodar o teste (falha)**

Run: `node node_modules/vitest/vitest.mjs run src/services/__tests__/LeveClient.login.test.ts`
Expected: FAIL.

- [ ] **Step 4: Implementar o esqueleto + `login()` em `src/services/LeveClient.ts`**

Preencha `LOGIN_ACTION`/`CAMPO_USUARIO`/`CAMPO_SENHA` com o capturado no Step 1 (os valores abaixo são o palpite padrão do Solus; confirme).

```ts
import { HttpClient } from './HttpClient.js';
import { parseForm, parseCsrfToken } from './HtmlParser.js';
import { logger } from '../utils/logger.js';
import type { Acesso } from '../config/companies.js';

const PORTAL = '/prestador/index.php';
// >>> Preencher com a captura do Step 1 <<<
const LOGIN_ACTION = '/prestador/index.php';
const CAMPO_USUARIO = 'usuario';
const CAMPO_SENHA = 'senha';

export class LeveClient {
  private _idSessao = '';
  private _csrf = '';

  constructor(
    private readonly acesso: Acesso,
    private readonly http: HttpClient = new HttpClient()
  ) {}

  get idSessao(): string {
    if (!this._idSessao) throw new Error('Sessao ausente — chame login() primeiro');
    return this._idSessao;
  }
  get csrf(): string {
    return this._csrf;
  }

  /** Extrai o idSessao (hex) de uma URL do portal. null se ausente. */
  static extrairIdSessao(url: string): string | null {
    const m = url.match(/[?&]idSessao=([a-f0-9]+)/i);
    return m ? m[1] : null;
  }

  /** Login HTTP-puro: GET pagina -> POST credenciais -> captura idSessao + csrf. */
  async login(): Promise<void> {
    const pagina = await this.http.get(PORTAL);
    const form = parseForm(pagina.html, 'formLogin');
    const fields: Record<string, string> = {
      ...(form?.fields ?? {}),
      [CAMPO_USUARIO]: this.acesso.usuario,
      [CAMPO_SENHA]: this.acesso.senha,
    };
    const resp = await this.http.postForm(form?.action || LOGIN_ACTION, fields);

    const id = LeveClient.extrairIdSessao(resp.url) || LeveClient.extrairIdSessao(resp.html);
    if (!id || /erro=-1/.test(resp.url)) {
      throw new Error(`Login HTTP falhou para "${this.acesso.id}" (usuario/senha? ou login exige browser — ver Task 9).`);
    }
    this._idSessao = id;
    this._csrf = parseCsrfToken(resp.html) || '';
    logger.info(`Login OK: ${this.acesso.name} (${this.acesso.id})`);
  }

  /** Semeia sessao vinda do fallback browser (Task 9), sem logar via HTTP. */
  semear(idSessao: string, cookies: Record<string, string>, csrf?: string): void {
    this._idSessao = idSessao;
    this.http.setCookiesFromPairs(cookies);
    if (csrf) this._csrf = csrf;
  }
}
```

- [ ] **Step 5: Rodar o teste (passa) + typecheck**

Run: `node node_modules/vitest/vitest.mjs run src/services/__tests__/LeveClient.login.test.ts && node node_modules/typescript/bin/tsc --noEmit`
Expected: PASS + sem erros de tipo.

- [ ] **Step 6: Validação e2e do login**

Com um `companies.local.json` real (1 acesso), rode um script pontual ou `npm run dev` (após Task 10). Confirme "Login OK". Se falhar por browser-only, prossiga para Task 9.

- [ ] **Step 7: Commit**

```bash
git add "AUTOMACAO - ALEEVIA THIAGAO/Recebimento-LeveSaude/src/services/LeveClient.ts" "AUTOMACAO - ALEEVIA THIAGAO/Recebimento-LeveSaude/src/services/__tests__/LeveClient.login.test.ts"
git commit -m "Recebimento-LeveSaude: LeveClient.login HTTP-puro + captura idSessao/csrf"
```

---

### Task 7: LeveClient — listar pagamentos por congênere

**Files:**
- Modify: `src/services/LeveClient.ts`
- Test: `src/services/__tests__/LeveClient.listar.test.ts`

**Interfaces:**
- Consumes: `parsePagamentos`, `parseCongeneres`, `parseForm`, `Pagamento`, `CongenereOpt` (Task 5).
- Produces: em `LeveClient`:
  - `listarCongeneres(): Promise<CongenereOpt[]>` — abre `demonstrativos.php` e lê o `<select>`.
  - `listarPagamentos(congenereValue: string, dtInicial: string, dtFinal: string): Promise<Pagamento[]>` — `POST demonstrativos.php` (form1) e parseia a tabela.

- [ ] **Step 1: Escrever o teste** (`src/services/__tests__/LeveClient.listar.test.ts`)

Injeta um `HttpClient` fake que devolve o fixture; valida que a URL/params do POST usam `tipoPesquisa=V`, o período e o congênere, e que o retorno é `Pagamento[]`.

```ts
import { describe, it, expect } from 'vitest';
import { LeveClient } from '../LeveClient.js';
import type { HttpResponse } from '../HttpClient.js';

const LISTA_HTML = `
<form id="form1" action="demonstrativos.php">
  <input type="hidden" name="csrf_token" value="tok32tok32tok32tok32tok32tok32to">
  <input type="hidden" name="SubForm" value="1">
  <input type="hidden" name="executante_id" value="27376402">
</form>
<table><tr>
  <td><input type="checkbox"></td><td>22/06/2026</td><td>11701</td><td>REF</td>
  <td>1.000,00</td><td>0,00</td><td>0,00</td><td>1.000,00</td><td>19/06/2026</td>
  <td><a onclick="demonstrativoPgtoXML('383521165');"></a></td>
</tr></table>`;

function fakeHttp(captura: { body?: string; url?: string }) {
  return {
    async get(): Promise<HttpResponse> { return { status: 200, url: 'x', html: LISTA_HTML }; },
    async postForm(url: string, fields: Record<string, string>): Promise<HttpResponse> {
      captura.url = url;
      captura.body = new URLSearchParams(fields).toString();
      return { status: 200, url: 'x', html: LISTA_HTML };
    },
  } as unknown as import('../HttpClient.js').HttpClient;
}

describe('LeveClient.listarPagamentos', () => {
  it('POSTa com tipoPesquisa=V, periodo e congenere; retorna Pagamento[]', async () => {
    const cap: { body?: string; url?: string } = {};
    const c = new LeveClient({ id: 'pb', name: 'X', usuario: 'u', senha: 's' }, fakeHttp(cap));
    c.semear('58bb78da398c6dba70baaabc203b7cd7', {});
    const pags = await c.listarPagamentos('1', '01/06/2026', '30/06/2026');
    expect(pags.map((p) => p.idPagamento)).toEqual(['383521165']);
    expect(cap.body).toContain('tipoPesquisa=V');
    expect(cap.body).toContain('congenere=1');
    expect(decodeURIComponent(cap.body!)).toContain('data_ini=01/06/2026');
    expect(decodeURIComponent(cap.body!)).toContain('data_fim=30/06/2026');
    expect(cap.url).toContain('demonstrativos.php');
    expect(cap.url).toContain('idSessao=58bb78da398c6dba70baaabc203b7cd7');
  });
});
```

- [ ] **Step 2: Rodar o teste (falha)**

Run: `node node_modules/vitest/vitest.mjs run src/services/__tests__/LeveClient.listar.test.ts`
Expected: FAIL (`listarPagamentos` não existe).

- [ ] **Step 3: Implementar os métodos em `LeveClient.ts`**

Adicione ao `LeveClient` (constantes de path no topo do arquivo):

```ts
// (topo do arquivo, junto às outras consts)
const DEMONSTRATIVOS = '/prestador/demonstrativos.php';
const TIPO_PESQUISA_PAGAMENTO = 'V'; // Data do pagamento

// (métodos da classe LeveClient)
async listarCongeneres(): Promise<import('./HtmlParser.js').CongenereOpt[]> {
  const url = `${DEMONSTRATIVOS}?idSessao=${this.idSessao}`;
  const resp = await this.http.get(url);
  if (!this._csrf) this._csrf = (await import('./HtmlParser.js')).parseCsrfToken(resp.html) || '';
  return (await import('./HtmlParser.js')).parseCongeneres(resp.html);
}

async listarPagamentos(
  congenereValue: string,
  dtInicial: string,
  dtFinal: string
): Promise<import('./HtmlParser.js').Pagamento[]> {
  const { parsePagamentos, parseForm, parseCsrfToken } = await import('./HtmlParser.js');
  const url = `${DEMONSTRATIVOS}?idSessao=${this.idSessao}`;

  // GET p/ obter o csrf/estado atual do form1
  const pagina = await this.http.get(url);
  const form = parseForm(pagina.html, 'form1');
  const csrf = parseCsrfToken(pagina.html) || this._csrf || (form?.fields.csrf_token ?? '');

  const fields: Record<string, string> = {
    ...(form?.fields ?? {}),
    csrf_token: csrf,
    tipoPesquisa: TIPO_PESQUISA_PAGAMENTO,
    data_ini: dtInicial,
    data_fim: dtFinal,
    congenere: congenereValue,
    enviar: '1',
  };
  const resp = await this.http.postForm(url, fields);
  const pags = parsePagamentos(resp.html);
  logger.info(`  Congenere ${congenereValue}: ${pags.length} pagamento(s) em ${dtInicial}..${dtFinal}`);
  return pags;
}
```

> Os names `data_ini`, `data_fim`, `tipoPesquisa`, `congenere`, `executante_id`, `csrf_token`, `SubForm` foram confirmados ao vivo (form `form1`). O `parseForm(..., 'form1')` já traz os hidden atuais; sobrescrevemos só o que muda.

- [ ] **Step 4: Rodar o teste (passa)**

Run: `node node_modules/vitest/vitest.mjs run src/services/__tests__/LeveClient.listar.test.ts`
Expected: PASS.

- [ ] **Step 5: Validação e2e da listagem (ajuste de índices se preciso)**

Com sessão real, liste 1 congênere/período conhecido. Compare a contagem com o portal. Salve o HTML em `samples/demonstrativos-<periodo>.html`. Se algum campo (líquido/vencimento) vier trocado, ajuste os índices `cells[n]` em `parsePagamentos` (Task 5) e re-rode os testes.

- [ ] **Step 6: Commit**

```bash
git add "AUTOMACAO - ALEEVIA THIAGAO/Recebimento-LeveSaude/src/services"
git commit -m "Recebimento-LeveSaude: listar pagamentos por congenere (POST form1, tipoPesquisa=V)"
```

---

### Task 8: LeveClient — baixar os 2 XML por pagamento

**Files:**
- Modify: `src/services/LeveClient.ts`
- Test: `src/services/__tests__/LeveClient.download.test.ts`

**Interfaces:**
- Consumes: `HttpClient.postFormBuffer` (Task 4).
- Produces: em `LeveClient`:
  - `baixarPagamentoXml(idPagamento: string, destDir: string): Promise<string | null>` → salva `pagamento/{idPagamento}.xml`, retorna o caminho ou null.
  - `baixarAnaliseXml(idPagamento: string, destDir: string): Promise<string | null>` → salva `analise/{idPagamento}.xml`.
  - Helper puro `pareceXml(buf: Buffer): boolean`.

- [ ] **Step 1: INVESTIGAÇÃO — fechar o payload do endpoint de análise**

Ao vivo, o POST mínimo em `demonstrativoXmlTiss.php` voltou vazio; o endpoint espera o payload do `form2`. Capture o request real:

1. Na listagem, expanda "mostrar detalhes" de uma linha e clique em **"Demonstrativo Analise de Contas XML"** (e **"Demonstrativo de pagamento XML"**).
2. No DevTools → Network, inspecione os 2 POSTs (`demonstrativoXmlTiss.php`, `demonstrativoPgtoXmlTiss.php`): copie o **Form Data** completo (nomes + quais valores são fixos: `idPagamento`, `csrf_token`, `SubForm`, `opcaoImpressao`, etc.).
3. Ajuste o objeto `camposDownload(idPagamento)` abaixo com os campos que o portal realmente envia.

Se a análise for um fluxo 2-passos (AJAX prepara → GET baixa), implemente os 2 passos aqui (o padrão de retry/redirect do HttpClient já cobre).

- [ ] **Step 2: Escrever o teste** (`src/services/__tests__/LeveClient.download.test.ts`)

```ts
import { describe, it, expect } from 'vitest';
import { existsSync, rmSync, readFileSync, mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { LeveClient } from '../LeveClient.js';

const XML = Buffer.from('<?xml version="1.0"?><ans:mensagemTISS>x</ans:mensagemTISS>', 'latin1');

function fakeHttp(cap: { url?: string; fields?: Record<string,string> }) {
  return {
    async postFormBuffer(url: string, fields: Record<string, string>) {
      cap.url = url; cap.fields = fields;
      return { status: 200, buffer: XML };
    },
  } as unknown as import('../HttpClient.js').HttpClient;
}

describe('LeveClient.baixarPagamentoXml', () => {
  it('salva pagamento/{id}.xml com idPagamento no POST', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'leve-dl-'));
    const cap: { url?: string; fields?: Record<string,string> } = {};
    const c = new LeveClient({ id: 'pb', name: 'X', usuario: 'u', senha: 's' }, fakeHttp(cap));
    c.semear('SESS', {}, 'CSRF');
    const p = await c.baixarPagamentoXml('383521165', dir);
    expect(p).toBe(join(dir, 'pagamento', '383521165.xml'));
    expect(existsSync(p!)).toBe(true);
    expect(readFileSync(p!, 'latin1')).toContain('mensagemTISS');
    expect(cap.fields!.idPagamento).toBe('383521165');
    expect(cap.url).toContain('demonstrativoPgtoXmlTiss.php');
    rmSync(dir, { recursive: true, force: true });
  });
});

describe('LeveClient.pareceXml', () => {
  it('reconhece XML e rejeita vazio/HTML', () => {
    expect(LeveClient.pareceXml(XML)).toBe(true);
    expect(LeveClient.pareceXml(Buffer.from(''))).toBe(false);
    expect(LeveClient.pareceXml(Buffer.from('<html>erro</html>'))).toBe(false);
  });
});
```

- [ ] **Step 3: Rodar o teste (falha)**

Run: `node node_modules/vitest/vitest.mjs run src/services/__tests__/LeveClient.download.test.ts`
Expected: FAIL.

- [ ] **Step 4: Implementar os métodos de download em `LeveClient.ts`**

```ts
// topo do arquivo
const PGTO_XML = '/prestador/demonstrativoPgtoXmlTiss.php';
const ANALISE_XML = '/prestador/demonstrativoXmlTiss.php';

// imports no topo:
// import { writeFileSync, mkdirSync, existsSync } from 'fs';
// import path from 'path';

// dentro da classe:

/** True se o buffer parece XML TISS (nao vazio, nao pagina HTML de erro). */
static pareceXml(buf: Buffer): boolean {
  if (!buf || buf.length === 0) return false;
  const head = buf.slice(0, 200).toString('latin1').trim().toLowerCase();
  if (head.startsWith('<!doctype') || head.startsWith('<html')) return false;
  return head.startsWith('<?xml') || head.includes('<ans:') || head.includes('mensagemtiss');
}

/** Campos do POST de download (confirmar/ajustar no Step 1). */
private camposDownload(idPagamento: string): Record<string, string> {
  return {
    csrf_token: this.csrf,
    SubForm: 'imprimir',
    idPagamento,
    opcaoImpressao: '',
  };
}

private async baixarXml(php: string, subdir: string, idPagamento: string, destDir: string): Promise<string | null> {
  const url = `${php}?idSessao=${this.idSessao}`;
  const { status, buffer } = await this.http.postFormBuffer(url, this.camposDownload(idPagamento));
  if (status !== 200 || !LeveClient.pareceXml(buffer)) {
    logger.warn(`  ${subdir}/${idPagamento}: sem XML valido (HTTP ${status}, ${buffer.length} bytes)`);
    return null;
  }
  const dir = path.join(destDir, subdir);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  const filePath = path.join(dir, `${idPagamento}.xml`); // deterministico
  writeFileSync(filePath, buffer);
  return filePath;
}

async baixarPagamentoXml(idPagamento: string, destDir: string): Promise<string | null> {
  return this.baixarXml(PGTO_XML, 'pagamento', idPagamento, destDir);
}

async baixarAnaliseXml(idPagamento: string, destDir: string): Promise<string | null> {
  return this.baixarXml(ANALISE_XML, 'analise', idPagamento, destDir);
}
```

- [ ] **Step 5: Rodar o teste (passa)**

Run: `node node_modules/vitest/vitest.mjs run src/services/__tests__/LeveClient.download.test.ts`
Expected: PASS.

- [ ] **Step 6: Validação e2e dos downloads**

Com sessão real, baixe os 2 XML de 1 pagamento. Abra os arquivos: devem começar com `<?xml` e ser TISS válido (pagamento vs análise). Se a análise vier vazia, revise `camposDownload`/fluxo 2-passos (Step 1).

- [ ] **Step 7: Commit**

```bash
git add "AUTOMACAO - ALEEVIA THIAGAO/Recebimento-LeveSaude/src/services"
git commit -m "Recebimento-LeveSaude: download dos 2 XML (pagamento + analise) por idPagamento"
```

---

### Task 9: Fallback de sessão via browser (`LeveSession.ts`) — condicional

> Só implemente se a Task 6 (login HTTP-puro) falhar por anti-bot/JS. Se o login HTTP funcionou, **pule esta task** e registre no README que o fallback não foi necessário.

**Files:**
- Create: `src/browser/LeveSession.ts`
- Modify: `src/services/LeveClient.ts` (usar o fallback no `login()`)

**Interfaces:**
- Consumes: `Acesso`; `LeveClient.semear` (Task 6).
- Produces: `class LeveSession` com `constructor(acesso: Acesso)`, `obterSessao(): Promise<{ idSessao: string; cookies: Record<string,string>; csrf?: string }>`, `fechar(): Promise<void>`.

- [ ] **Step 1: Implementar `src/browser/LeveSession.ts`**

Espelha o `OrizonSession` (headless-first). Abre o portal, preenche `#usuario`/`#senha` (confirmar seletores) com as credenciais do acesso, clica em "Entrar", espera `principal.php?idSessao=`, extrai `idSessao` da URL + os cookies do contexto + o `csrf_token` da página.

```ts
import { chromium, type Browser, type BrowserContext } from 'playwright';
import { logger } from '../utils/logger.js';
import type { Acesso } from '../config/companies.js';

const LOGIN_URL = 'https://web.solus.levesaude.com.br/prestador/index.php';

export class LeveSession {
  private browser?: Browser;
  private context?: BrowserContext;
  constructor(private readonly acesso: Acesso) {}

  async obterSessao(): Promise<{ idSessao: string; cookies: Record<string, string>; csrf?: string }> {
    const headless = process.env.HEADLESS !== 'false';
    this.browser = await chromium.launch({ headless, args: ['--disable-blink-features=AutomationControlled'] });
    this.context = await this.browser.newContext();
    const page = await this.context.newPage();
    await page.goto(LOGIN_URL, { waitUntil: 'domcontentloaded' });

    // Seletores confirmar ao vivo (Login/Senha):
    await page.fill('input[placeholder="Login"], #usuario', this.acesso.usuario);
    await page.fill('input[placeholder="Senha"], #senha', this.acesso.senha);
    await Promise.all([
      page.waitForURL(/principal\.php\?idSessao=/, { timeout: 30000 }).catch(() => {}),
      page.click('button:has-text("Entrar"), input[type=button]'),
    ]);

    const url = page.url();
    const idSessao = (url.match(/idSessao=([a-f0-9]+)/i) || [])[1];
    if (!idSessao) throw new Error(`Fallback browser: login falhou para "${this.acesso.id}" (captcha/MFA?).`);

    const cookiesArr = await this.context.cookies();
    const cookies: Record<string, string> = {};
    for (const c of cookiesArr) cookies[c.name] = c.value;
    const csrf = await page
      .locator('input[name="csrf_token"]').first().getAttribute('value').catch(() => null);
    logger.info(`Fallback browser: sessao obtida p/ ${this.acesso.id}.`);
    return { idSessao, cookies, csrf: csrf || undefined };
  }

  async fechar(): Promise<void> {
    await this.context?.close().catch(() => {});
    await this.browser?.close().catch(() => {});
  }
}
```

- [ ] **Step 2: Ligar o fallback no `LeveClient.login()`**

Envolva o login HTTP num try; no catch, use o `LeveSession` e `semear`:

```ts
// no topo: import { LeveSession } from '../browser/LeveSession.js';
async login(): Promise<void> {
  try {
    await this.loginHttp(); // renomeie o corpo atual do login() para loginHttp()
    return;
  } catch (e) {
    logger.warn(`Login HTTP falhou (${e instanceof Error ? e.message : e}). Tentando fallback browser...`);
  }
  const sess = new LeveSession(this.acesso);
  try {
    const { idSessao, cookies, csrf } = await sess.obterSessao();
    this.semear(idSessao, cookies, csrf);
    logger.info(`Login OK (fallback browser): ${this.acesso.name}`);
  } finally {
    await sess.fechar();
  }
}
```

- [ ] **Step 3: Typecheck + e2e**

Run: `node node_modules/typescript/bin/tsc --noEmit`
Expected: sem erros. Rode `npm run dev` e confirme login por um dos caminhos.

- [ ] **Step 4: Commit**

```bash
git add "AUTOMACAO - ALEEVIA THIAGAO/Recebimento-LeveSaude/src"
git commit -m "Recebimento-LeveSaude: fallback de sessao via browser (Playwright headless)"
```

---

### Task 10: Excel por congênere (`XlsxExporter.ts`)

**Files:**
- Create: `src/services/XlsxExporter.ts`
- Test: `src/services/__tests__/XlsxExporter.test.ts`

**Interfaces:**
- Consumes: `Pagamento` (Task 5).
- Produces: `exportarPagamentosXlsx(pagamentos: Pagamento[], meta: { acesso: string; congenere: string }, filePath: string): void`.

- [ ] **Step 1: Escrever o teste** (`src/services/__tests__/XlsxExporter.test.ts`)

```ts
import { describe, it, expect } from 'vitest';
import { existsSync, rmSync, mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import * as XLSX from 'xlsx';
import { exportarPagamentosXlsx } from '../XlsxExporter.js';

describe('exportarPagamentosXlsx', () => {
  it('gera um xlsx com 1 linha por pagamento', () => {
    const dir = mkdtempSync(join(tmpdir(), 'leve-xls-'));
    const f = join(dir, 'demonstrativos_LEVE.xlsx');
    exportarPagamentosXlsx(
      [{ idPagamento: '1', vencimento: '22/06/2026', lote: '11701', credito: '1.000,00', debito: '0,00', glosas: '0,00', liquido: '1.000,00', dataPagamento: '19/06/2026' }],
      { acesso: 'pb', congenere: 'LEVE' },
      f
    );
    expect(existsSync(f)).toBe(true);
    const wb = XLSX.readFile(f);
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]]);
    expect(rows).toHaveLength(1);
    expect((rows[0] as Record<string, unknown>).idPagamento).toBe(1);
    rmSync(dir, { recursive: true, force: true });
  });
});
```

- [ ] **Step 2: Rodar o teste (falha)**

Run: `node node_modules/vitest/vitest.mjs run src/services/__tests__/XlsxExporter.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementar `src/services/XlsxExporter.ts`**

```ts
import * as XLSX from 'xlsx';
import { mkdirSync, existsSync } from 'fs';
import path from 'path';
import type { Pagamento } from './HtmlParser.js';

export function exportarPagamentosXlsx(
  pagamentos: Pagamento[],
  meta: { acesso: string; congenere: string },
  filePath: string
): void {
  const linhas = pagamentos.map((p) => ({
    acesso: meta.acesso,
    congenere: meta.congenere,
    idPagamento: p.idPagamento,
    vencimento: p.vencimento,
    lote: p.lote,
    credito: p.credito,
    debito: p.debito,
    glosas: p.glosas,
    liquido: p.liquido,
    dataPagamento: p.dataPagamento,
  }));
  const ws = XLSX.utils.json_to_sheet(linhas);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Pagamentos');
  const dir = path.dirname(filePath);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  XLSX.writeFile(wb, filePath);
}
```

- [ ] **Step 4: Rodar o teste (passa)**

Run: `node node_modules/vitest/vitest.mjs run src/services/__tests__/XlsxExporter.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add "AUTOMACAO - ALEEVIA THIAGAO/Recebimento-LeveSaude/src/services/XlsxExporter.ts" "AUTOMACAO - ALEEVIA THIAGAO/Recebimento-LeveSaude/src/services/__tests__/XlsxExporter.test.ts"
git commit -m "Recebimento-LeveSaude: Excel por congenere (1 linha por pagamento)"
```

---

### Task 11: Orquestração (`index.ts`) + menu + README

**Files:**
- Create: `src/index.ts`, `src/utils/menu.ts`, `README.md`
- Create: `MELHORIAS-OPERADORAS.md`

**Interfaces:**
- Consumes: tudo acima (`loadAcessos`, `getAcessoById`, `getPeriodo`, `slugPeriodo`, `LeveClient`, `exportarPagamentosXlsx`, `getCompanyArg`, `getPeriodoArgs`, `sanitizeForFilename`, `config`).
- Produces: binário `npm run dev`.

- [ ] **Step 1: Implementar `src/utils/menu.ts`**

```ts
import { createInterface } from 'readline';
import type { Acesso } from '../config/companies.js';

/** Menu simples de seleção de prestador. Retorna id, '--all' ou null (cancelar). */
export async function selecionarPrestador(acessos: Acesso[]): Promise<string | null> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const pergunta = (q: string) => new Promise<string>((res) => rl.question(q, res));
  console.log('\nPrestadores:');
  acessos.forEach((a, i) => console.log(`  ${i + 1}) ${a.name} (${a.id})`));
  console.log('  0) TODOS');
  const resp = (await pergunta('Escolha: ')).trim();
  rl.close();
  if (resp === '0') return '--all';
  const idx = parseInt(resp, 10) - 1;
  return acessos[idx] ? acessos[idx].id : null;
}
```

- [ ] **Step 2: Implementar `src/index.ts`**

```ts
import 'dotenv/config';
import path from 'path';
import { logger, logHeader, logEtapa } from './utils/logger.js';
import { getCompanyArg, getPeriodoArgs } from './utils/cli.js';
import { selecionarPrestador } from './utils/menu.js';
import { sanitizeForFilename } from './utils/sanitize.js';
import { config } from './config/index.js';
import { loadAcessos, getAcessoById, type Acesso } from './config/companies.js';
import { getPeriodo, slugPeriodo } from './config/periodos.js';
import { LeveClient } from './services/LeveClient.js';
import { exportarPagamentosXlsx } from './services/XlsxExporter.js';

async function acessosAlvo(acessos: Acesso[]): Promise<Acesso[]> {
  const arg = getCompanyArg();
  if (arg === '--all') return acessos;
  if (arg) {
    const a = getAcessoById(acessos, arg);
    if (!a) throw new Error(`Acesso nao encontrado: ${arg}`);
    return [a];
  }
  if (process.stdin.isTTY) {
    const escolha = await selecionarPrestador(acessos);
    if (escolha === null) return [];
    if (escolha === '--all') return acessos;
    const a = getAcessoById(acessos, escolha);
    return a ? [a] : [];
  }
  return acessos;
}

async function processarAcesso(acesso: Acesso, dtInicial: string, dtFinal: string): Promise<void> {
  logHeader(`Leve Saude — ${acesso.name} (${acesso.id})`);
  const client = new LeveClient(acesso);

  logEtapa(1, 3, 'Login');
  await client.login();

  const baseDir = path.join(config.paths.downloads, slugPeriodo(dtInicial, dtFinal), sanitizeForFilename(acesso.id));
  const congeneres = await client.listarCongeneres();
  logger.info(`Congeneres: ${congeneres.map((c) => c.nome).join(' | ') || '(nenhuma)'}`);

  let totalPgto = 0;
  let totalAnalise = 0;
  for (const cong of congeneres) {
    logEtapa(2, 3, `Congenere ${cong.nome}`);
    const congDir = path.join(baseDir, sanitizeForFilename(cong.nome));
    const pagamentos = await client.listarPagamentos(cong.value, dtInicial, dtFinal);
    for (const p of pagamentos) {
      if (await client.baixarPagamentoXml(p.idPagamento, congDir)) totalPgto++;
      if (await client.baixarAnaliseXml(p.idPagamento, congDir)) totalAnalise++;
    }
    if (pagamentos.length > 0) {
      const congSafe = sanitizeForFilename(cong.nome);
      exportarPagamentosXlsx(pagamentos, { acesso: acesso.id, congenere: cong.nome }, path.join(congDir, `demonstrativos_${congSafe}.xlsx`));
    }
  }
  logEtapa(3, 3, 'Fim do acesso');
  logger.info(`${acesso.id}: ${totalPgto} XML pagamento | ${totalAnalise} XML analise`);
}

async function main(): Promise<void> {
  logHeader('Recebimento Leve Saude — Demonstrativos de Pagamento + Analise');
  const acessos = loadAcessos();
  const alvo = await acessosAlvo(acessos);
  if (alvo.length === 0) { logger.warn('Nenhum acesso selecionado.'); return; }

  const { dtInicial, dtFinal } = getPeriodo(getPeriodoArgs());
  logger.info(`Periodo: ${dtInicial} a ${dtFinal} | ${alvo.length} acesso(s)`);

  let ok = 0, falhas = 0;
  for (const a of alvo) {
    try { await processarAcesso(a, dtInicial, dtFinal); ok++; }
    catch (e) { falhas++; logger.error(`Falha em ${a.id}: ${e instanceof Error ? e.message : e}`); }
  }
  logHeader(`Fim — ${ok} ok, ${falhas} falha(s)`);
  if (falhas > 0 && ok === 0) process.exitCode = 1;
}

main().catch((e) => { logger.error(`Erro fatal: ${e instanceof Error ? e.stack : e}`); process.exitCode = 1; });
```

- [ ] **Step 3: Escrever `README.md`** (passo a passo de operador — mesmo estilo do Faturamento-Orizon)

Inclua: pré-requisitos (Node 18+, `npx playwright install chromium` só se usar o fallback), `companies.local.json` (array), período (`.env`/CLI), como rodar (`npm run dev`, `--company/--all`, `--inicio/--fim`), árvore da saída, e uma tabela de problemas comuns. Documente se o fallback browser foi ou não necessário.

- [ ] **Step 4: Escrever `MELHORIAS-OPERADORAS.md`** (log inicial)

```markdown
# Melhorias — Recebimento Leve Saude

- 2026-07-18: bot criado. Baixa por periodo/acesso/congenere os XML de Demonstrativo
  de Pagamento + Analise de Contas do portal Solus. HTTP-puro (idSessao+cookie+csrf),
  fallback browser p/ sessao. Excel por congenere.
```

- [ ] **Step 5: Typecheck + todos os testes**

Run: `node node_modules/typescript/bin/tsc --noEmit && node node_modules/vitest/vitest.mjs run`
Expected: sem erros de tipo; TODOS os testes PASSAM.

- [ ] **Step 6: Validação e2e completa**

Com `companies.local.json` real + `.env` com 1 competência, rode `npm run dev`. Confira: login OK, congêneres listadas, XMLs de pagamento e análise salvos por congênere, Excel gerado, contagem batendo com o portal. Abra 1 par de XML e valide o padrão TISS.

- [ ] **Step 7: Commit**

```bash
git add "AUTOMACAO - ALEEVIA THIAGAO/Recebimento-LeveSaude"
git commit -m "Recebimento-LeveSaude: orquestracao multi-acesso x congenere + menu + README"
```

---

## Notas finais

- **Atualizar a memória** ao concluir: criar `aleevia-recebimento-levesaude.md` (padrão dos outros bots) + linha no `MEMORY.md`, registrando o mapa do portal, o resultado do login (HTTP-puro vs fallback) e o payload final do endpoint de análise.
- Os 2 pontos de investigação (Task 6 Step 1 e Task 8 Step 1) são os únicos que dependem de captura ao vivo; todo o resto é determinístico e testado.
