import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { existsSync, mkdirSync } from 'fs';
import path from 'path';
import { logger } from '../utils/logger.js';
import type { Conta } from '../config/credenciais.js';
import type { OrizonHttp } from '../services/OrizonApi.js';

const PORTAL = 'https://portal.orizon.com.br/fature/prestador.html';
const DASHBOARD = PORTAL + '#/dashboard';
const LISTA_LOTES = PORTAL + '#/lote';

interface AuthCapturada {
  apiKey?: string;
  userKey?: string;
  prestadorId?: number;
}

/**
 * Sessao logada no portal Orizon Fature — HEADLESS e 100% AUTOMATICA.
 *
 * ESPELHA o robo web ja validado (aleevia-orizon bradesco/scripts/orizon-web/_comum.mjs):
 * o pulo do gato e visitar o PORTAL/dashboard ANTES (estabelece cookies/clearance);
 * ir direto na URL de login SSO num contexto novo cai no site publico. So depois
 * do aquecimento a URL de login (CRUA, sem encodar) mostra o Keycloak. Reusa a
 * sessao em .session.json (a 1a vez loga, as proximas reaproveitam os cookies).
 *
 * A API de dados exige o cookie de sessao; as chaves (X-API-Key/user_Key/Prestador_Id)
 * sao capturadas dos requests do SPA. As chamadas de dados vao por context.request.
 */
export class OrizonSession {
  private browser?: Browser;
  private context?: BrowserContext;
  private auth: AuthCapturada = {};

  constructor(private readonly conta: Conta) {}

  /** Arquivo de sessao POR ACESSO (cookies isolados por login). */
  private get sessionFile(): string {
    return path.join(process.cwd(), `.session.${this.conta.id}.json`);
  }

  /** Abre navegador + contexto (reusa a sessao do acesso) e liga a captura de chaves. */
  private async abrir(headless: boolean): Promise<Page> {
    this.browser = await chromium.launch({
      headless,
      slowMo: headless ? 0 : 120,
      // "stealth" leve: reduz sinais de automacao (ajuda o login frio passar headless)
      args: ['--disable-blink-features=AutomationControlled'],
    });
    this.context = await this.browser.newContext({
      ...(existsSync(this.sessionFile) ? { storageState: this.sessionFile } : {}),
      userAgent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
      viewport: { width: 1366, height: 768 },
    });
    this.context.on('request', (req) => {
      try {
        const h = req.headers();
        if (h['x-api-key']) this.auth.apiKey = h['x-api-key'];
        if (h['user_key']) this.auth.userKey = h['user_key'];
        const m = req.url().match(/[?&]Prestador_Id=(\d+)/i);
        if (m) this.auth.prestadorId = parseInt(m[1], 10);
      } catch {
        /* ignore */
      }
    });
    return this.context.newPage();
  }

  async iniciar(): Promise<void> {
    const soHeadless = process.env.HEADLESS === 'true'; // nunca abre janela (falha se nao logar)

    // 1) Tenta HEADLESS: reuso de sessao OU login frio com "stealth" (pode passar sem janela).
    logger.info(`Acesso ${this.conta.id}: tentando em HEADLESS (sem janela)...`);
    let page = await this.abrir(true);
    let logado = await this.estaLogado(page);
    if (logado) {
      logger.info('Sessao valida reaproveitada (headless).');
    } else {
      logado = await this.fazerLogin(page).then(() => true).catch(() => false);
      if (logado) logger.info('Login frio passou em HEADLESS (stealth) — sem janela.');
    }

    // 2) HEADLESS nao logou (anti-bot no login frio) -> abre JANELA e reloga (automatico).
    if (!logado) {
      if (soHeadless) {
        await this.fechar();
        throw new Error(
          `Acesso ${this.conta.id}: login frio falhou em HEADLESS (HEADLESS=true). A Orizon barra login sem janela; tire HEADLESS=true p/ permitir a janela de relogin.`
        );
      }
      logger.warn('HEADLESS nao logou (anti-bot no login frio). Abrindo janela p/ relogar (automatico)...');
      await this.fechar();
      page = await this.abrir(false);
      if (!(await this.estaLogado(page))) await this.fazerLogin(page);
    }

    await this.context!.storageState({ path: this.sessionFile });

    // Aquece a Lista de Lotes p/ disparar os requests com as chaves + Prestador_Id.
    // Poll: o Prestador_Id so vem em alguns requests; no reuso de sessao pode demorar.
    if (this.conta.prestadorId) this.auth.prestadorId = this.conta.prestadorId;
    await page.goto(LISTA_LOTES, { waitUntil: 'domcontentloaded' }).catch(() => {});
    const capturouTudo = () => !!(this.auth.apiKey && this.auth.userKey && this.auth.prestadorId);
    for (let i = 0; i < 25 && !capturouTudo(); i++) {
      await page.waitForTimeout(1000);
      // A cada ~5s re-dispara os requests do SPA (garante o request com Prestador_Id)
      if (i === 4 || i === 10 || i === 17) {
        await page
          .evaluate(() => {
            try {
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              (window as any).angular.element(document.body).injector().get('$route').reload();
            } catch {
              /* ignore */
            }
          })
          .catch(() => {});
      }
    }

    if (!capturouTudo()) {
      throw new Error(
        `Nao capturei as chaves de API/Prestador_Id (apiKey=${!!this.auth.apiKey}, userKey=${!!this.auth.userKey}, prestadorId=${this.auth.prestadorId ?? '?'}). ` +
          'Voce pode fixar "prestadorId" no companies.local.json desse acesso, ou rode com HEADLESS=false p/ diagnosticar.'
      );
    }
    logger.info(`Sessao pronta (prestador ${this.auth.prestadorId}).`);
  }

  /** Logado? Navega ao dashboard (AQUECE cookies) e confirma pelo menu. */
  private async estaLogado(page: Page): Promise<boolean> {
    if (!page.url().includes('portal.orizon.com.br/fature')) {
      await page.goto(DASHBOARD, { waitUntil: 'domcontentloaded' }).catch(() => {});
    }
    await page.waitForTimeout(3000);
    if (this.noPublicoOuSso(page.url())) return false;
    return page
      .waitForSelector('text=Enviar XML TISS', { timeout: 12000, state: 'visible' })
      .then(() => true)
      .catch(() => false);
  }

  private noPublicoOuSso(url: string): boolean {
    return /www\.orizon\.com\.br|sso-fature\.orizon\.com\.br/i.test(url);
  }

  private async paginaLogada(page: Page): Promise<boolean> {
    if (this.noPublicoOuSso(page.url())) return false;
    return page.locator('text=Enviar XML TISS').first().isVisible().catch(() => false);
  }

  /** Auto-login no Keycloak (credenciais do companies.local.json). loginUrl CRUA. */
  private async fazerLogin(page: Page): Promise<void> {
    if (!this.conta.loginUrl) {
      throw new Error(`Acesso "${this.conta.id}": sessao ausente e "loginUrl" nao definido no companies.local.json.`);
    }
    logger.info(`Acesso ${this.conta.id}: logando automaticamente...`);
    // OAuth encadeia redirects; o goto pode abortar (ERR_ABORTED) e isso e esperado.
    await page.goto(this.conta.loginUrl, { waitUntil: 'domcontentloaded' }).catch(() => {});
    await page.waitForTimeout(3500);

    // SSO ainda ativo -> ja voltou logado
    if (await this.paginaLogada(page)) {
      logger.info('Login via SSO existente OK.');
      return;
    }

    // Form do Keycloak -> preenche
    const temForm = await page
      .waitForSelector('#username, input[name=username]', { timeout: 15000 })
      .then(() => true)
      .catch(() => false);
    if (temForm) {
      logger.info('Tela de login detectada — preenchendo credenciais...');
      await page.fill('#username, input[name=username]', this.conta.usuario);
      await page.fill('#password, input[name=password]', this.conta.senha);
      await Promise.all([
        page.waitForNavigation({ waitUntil: 'domcontentloaded' }).catch(() => {}),
        page.click('#kc-login, button[type=submit], input[type=submit]'),
      ]);
      await page.waitForTimeout(4000);
    }

    if (!(await this.estaLogado(page))) {
      await this.diagnosticar(page);
      throw new Error(
        'Login falhou (caiu no site publico ou pediu MFA/CAPTCHA). Veja screenshots/orizon-login-fail.png; ' +
          'confira usuario/senha/loginUrl; se aparecer captcha, me avise.'
      );
    }
    logger.info('Login OK.');
  }

  private async diagnosticar(page: Page): Promise<void> {
    try {
      const url = page.url().replace(/((?:user_key|token|code|session_state)=)[^&]+/gi, '$1<oculto>');
      const title = await page.title().catch(() => '');
      const temUser = await page.locator('#username, input[name=username]').first().isVisible().catch(() => false);
      logger.warn(`DIAGNOSTICO login: url=${url} | title="${title}" | campoUsuario=${temUser}`);
      const dir = path.join(process.cwd(), 'screenshots');
      if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
      const shot = path.join(dir, 'orizon-login-fail.png');
      await page.screenshot({ path: shot, fullPage: true }).catch(() => {});
      logger.warn(`DIAGNOSTICO screenshot: ${shot}`);
    } catch (e) {
      logger.warn(`DIAGNOSTICO falhou: ${e instanceof Error ? e.message : e}`);
    }
  }

  private headers(): Record<string, string> {
    return {
      Accept: 'application/json',
      'X-API-Key': this.auth.apiKey!,
      user_Key: this.auth.userKey!,
      'Cache-Control': 'no-cache',
    };
  }

  get prestadorId(): number {
    if (!this.auth.prestadorId) throw new Error('Auth ausente — chame iniciar() primeiro');
    return this.auth.prestadorId;
  }

  get http(): OrizonHttp {
    const ctx = this.context;
    const headers = this.headers();
    if (!ctx) throw new Error('Contexto ausente — chame iniciar() primeiro');
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    return {
      async getJson(url: string): Promise<unknown> {
        let delay = 1500;
        let ultimoErro = '';
        for (let attempt = 1; attempt <= 5; attempt++) {
          let resp;
          try {
            resp = await ctx.request.get(url, { headers, timeout: 90000 });
          } catch (e) {
            ultimoErro = e instanceof Error ? e.message : String(e);
            if (attempt < 5) {
              logger.warn(`  conexao falhou (${ultimoErro}), tentativa ${attempt}/5, aguardando ${delay}ms...`);
              await sleep(delay);
              delay = Math.min(delay * 2, 15000);
              continue;
            }
            throw e;
          }
          const st = resp.status();
          // 429/502/503/504 = transitorio do gateway -> retry com backoff
          if ((st === 429 || st === 502 || st === 503 || st === 504) && attempt < 5) {
            ultimoErro = `HTTP ${st}`;
            logger.warn(`  ${ultimoErro} (transitorio), tentativa ${attempt}/5, aguardando ${delay}ms...`);
            await sleep(delay);
            delay = Math.min(delay * 2, 15000);
            continue;
          }
          if (!resp.ok()) throw new Error(`HTTP ${st} em ${url}`);
          return resp.json();
        }
        throw new Error(`Falha apos retries (${ultimoErro}) em ${url}`);
      },
      async getBuffer(url: string): Promise<Buffer | null> {
        let delay = 1500;
        for (let attempt = 1; attempt <= 5; attempt++) {
          let resp;
          try {
            resp = await ctx.request.get(url, { headers, timeout: 120000 });
          } catch (e) {
            if (attempt < 5) {
              await sleep(delay);
              delay = Math.min(delay * 2, 15000);
              continue;
            }
            throw e;
          }
          const st = resp.status();
          if ((st === 429 || st === 502 || st === 503 || st === 504) && attempt < 5) {
            await sleep(delay);
            delay = Math.min(delay * 2, 15000);
            continue;
          }
          if (st === 204) return null; // sem conteudo (lote sem XML auditado)
          if (!resp.ok()) throw new Error(`HTTP ${st} em ${url}`);
          return Buffer.from(await resp.body());
        }
        return null;
      },
    };
  }

  async fechar(): Promise<void> {
    await this.context?.close().catch(() => {});
    await this.browser?.close().catch(() => {});
  }
}
