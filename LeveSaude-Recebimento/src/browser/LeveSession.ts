import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { logger } from '../utils/logger.js';
import type { Acesso } from '../config/companies.js';

const BASE = 'https://web.solus.levesaude.com.br';
const LOGIN_URL = `${BASE}/prestador/index.php`;
const DEMONSTRATIVOS_URL = `${BASE}/prestador/demonstrativos.php`;

export interface SessaoLeve {
  idSessao: string;
  cookies: Record<string, string>;
  csrf?: string;
}

/**
 * Login no portal Leve Saude (Solus) via BROWSER — obrigatorio.
 *
 * Por que browser e nao HTTP puro: o login usa AES (crypto.subtle) + base64 e um
 * token reCAPTCHA v3 gerado pela propria pagina (ver docs/PORTAL-LEVE.md). O
 * reCAPTCHA nao e replicavel/contornavel em HTTP, entao deixamos a pagina fazer o
 * login e capturamos idSessao + cookies. Depois disso os dados sao HTTP puro.
 *
 * Tenta HEADLESS primeiro; se o anti-bot (reCAPTCHA score) barrar, reabre em
 * janela (HEADED). Com HEADLESS=true nunca abre janela (falha com mensagem clara).
 */
export class LeveSession {
  private browser?: Browser;
  private context?: BrowserContext;

  constructor(private readonly acesso: Acesso) {}

  async obterSessao(): Promise<SessaoLeve> {
    const env = process.env.HEADLESS;

    // HEADLESS=false -> janela direto (operador supervisiona o login).
    if (env === 'false') {
      logger.info(`Acesso ${this.acesso.id}: login via browser (janela, HEADLESS=false)...`);
      const s = await this.tentar(false);
      if (!s) throw new Error(`Acesso ${this.acesso.id}: login via browser falhou (reCAPTCHA/credenciais?).`);
      return s;
    }

    // Padrao: headless primeiro; se barrar e HEADLESS!=true, reabre em janela.
    logger.info(`Acesso ${this.acesso.id}: login via browser (headless)...`);
    let sessao = await this.tentar(true);
    if (!sessao && env !== 'true') {
      logger.warn('Login headless nao passou (reCAPTCHA/anti-bot). Reabrindo em janela...');
      sessao = await this.tentar(false);
    }

    if (!sessao) {
      throw new Error(
        `Acesso ${this.acesso.id}: login via browser falhou` +
          (env === 'true' ? ' (HEADLESS=true — remova p/ permitir a janela).' : ' (reCAPTCHA/credenciais?).')
      );
    }
    return sessao;
  }

  private async tentar(headless: boolean): Promise<SessaoLeve | null> {
    await this.fechar();
    this.browser = await chromium.launch({
      headless,
      // headed (headless=false) mas fora da area visivel: mantem o browser "real"
      // (necessario p/ passar o reCAPTCHA) sem abrir janela na frente do usuario.
      args: headless
        ? ['--disable-blink-features=AutomationControlled']
        : ['--disable-blink-features=AutomationControlled', '--window-position=-32000,-32000'],
    });
    this.context = await this.browser.newContext({
      userAgent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
      viewport: { width: 1366, height: 768 },
    });
    const page = await this.context.newPage();

    try {
      await page.goto(LOGIN_URL, { waitUntil: 'domcontentloaded' });
      await page.fill('#operador', this.acesso.usuario);
      await page.fill('#senha', this.acesso.senha);
      // O botao dispara efetuaLogin() (AES + base64 + reCAPTCHA) e, no sucesso,
      // faz window.location.href = <principal.php?idSessao=...>.
      await page.locator('#entrar, input[name="entrar"], button:has-text("Entrar")').first().click();
      await page.waitForURL(/principal\.php\?idSessao=/i, { timeout: 30000 });
    } catch {
      return null;
    }

    const idSessao = (page.url().match(/idSessao=([a-f0-9]+)/i) || [])[1];
    if (!idSessao) return null;

    const cookies: Record<string, string> = {};
    for (const c of await this.context.cookies()) cookies[c.name] = c.value;

    const csrf = await this.raspaCsrf(page);
    logger.info(`Acesso ${this.acesso.id}: sessao obtida (headless=${headless}).`);
    return { idSessao, cookies, csrf };
  }

  /** Abre demonstrativos.php e le o hidden csrf_token (opcional; os metodos de dados tambem raspam). */
  private async raspaCsrf(page: Page): Promise<string | undefined> {
    try {
      const id = (page.url().match(/idSessao=([a-f0-9]+)/i) || [])[1];
      await page.goto(`${DEMONSTRATIVOS_URL}?idSessao=${id}`, { waitUntil: 'domcontentloaded' });
      const v = await page.locator('input[name="csrf_token"]').first().getAttribute('value');
      return v || undefined;
    } catch {
      return undefined;
    }
  }

  async fechar(): Promise<void> {
    await this.context?.close().catch(() => {});
    await this.browser?.close().catch(() => {});
    this.context = undefined;
    this.browser = undefined;
  }
}
