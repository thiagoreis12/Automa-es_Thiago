import type { Page } from 'playwright';
import { BasePage } from './BasePage.js';
import type { Unidade } from '../config/companies.js';
import { logger } from '../utils/logger.js';
import { sleep } from '../utils/retry.js';

export class LoginPage extends BasePage {
  private readonly selectors = {
    usuario: '#usuario',
    senha: '#senha',
    localAtendimento: '#localAtendimento',
    autorizador: '#autorizadorLocalAtendimento',
    executor: '#cdExecutorCabecalho',
    entrar:
      '#botao-login, #btnLogin, input[type="submit"], button[type="submit"], input[value*="Login" i], input[value*="Entrar" i], button:has-text("Login"), button:has-text("Entrar")',
  };

  constructor(page: Page) {
    super(page);
  }

  private appOrigin = '';

  async performLogin(usuario: string, senha: string, unidade?: Pick<Unidade, 'match' | 'autorizadorMatch'>): Promise<boolean> {
    try {
      logger.info('Preenchendo credenciais...');
      if (this.page.url().startsWith('https://')) {
        this.appOrigin = new URL(this.page.url()).origin;
      }
      const userInput = this.page.locator(this.selectors.usuario);
      await userInput.waitFor({ state: 'visible', timeout: 30000 });
      await this.page.evaluate(
        ({ sel, val }) => {
          const el = document.querySelector(sel) as HTMLInputElement | null;
          if (!el) return;
          el.removeAttribute('type');
          el.value = val;
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        },
        { sel: this.selectors.usuario, val: usuario }
      );
      await sleep(300);
      if (!(await userInput.inputValue())) {
        await userInput.fill('');
        await userInput.pressSequentially(usuario, { delay: 30 });
      }
      await this.waitAndFill(this.selectors.senha, senha);
      await this.page.locator(this.selectors.senha).press('Tab');
      await sleep(2000);

      if (unidade) {
        const ok = await this.selectAutorizadorNoLogin(unidade.match, unidade.autorizadorMatch);
        if (!ok) return false;
      } else if (await this.page.locator(this.selectors.autorizador).isVisible().catch(() => false)) {
        const opts = await this.page.locator(`${this.selectors.autorizador} option`).allTextContents();
        logger.info(`Autorizadores disponiveis: ${opts.filter(Boolean).join(' | ')}`);
        const first = this.page.locator(`${this.selectors.autorizador} option`).nth(1);
        const val = await first.getAttribute('value');
        if (val) await this.page.locator(this.selectors.autorizador).selectOption(val);
      }

      const botaoLogin = this.page.locator('#botao-login');
      if (await botaoLogin.count()) {
        await this.page
          .waitForFunction(() => {
            const b = document.querySelector('#botao-login') as HTMLButtonElement | null;
            return !!b && !b.disabled;
          }, { timeout: 8000 })
          .catch(() => {});
        await botaoLogin.click({ force: true });
      } else {
        const entrar = this.page.locator(this.selectors.entrar).first();
        if (await entrar.count()) {
          await entrar.click();
        } else {
          await this.page.locator(this.selectors.senha).press('Enter');
        }
      }

      await Promise.race([
        this.page.waitForURL((u) => !/\/mvautorizadorguias\/?$/.test(u.pathname) && !u.href.startsWith('chrome-error://'), {
          timeout: 25000,
        }),
        this.page.waitForSelector('#usuario', { state: 'hidden', timeout: 25000 }),
      ]).catch(() => {});
      await this.page.waitForLoadState('domcontentloaded').catch(() => {});
      await sleep(1500);

      if (this.page.url().startsWith('chrome-error://') || this.page.url().startsWith('http://')) {
        logger.warn(`Redirect pos-login instavel (${this.page.url()}) — reabrindo via HTTPS`);
        await this.reopenAppHttps();
      }

      if (this.page.url().startsWith('chrome-error://')) {
        logger.warn('Sessao ainda sem pagina HTTPS — tentando POST direto');
        await this.loginViaPost(usuario, senha);
      }

      if (this.page.url().startsWith('chrome-error://')) {
        logger.warn('Login: conexao recusada pelo portal (chrome-error)');
        return false;
      }

      if (this.page.url().includes('guia_erro_externo')) {
        logger.error('Login rejeitado pelo portal (local/autorizador invalido)');
        return false;
      }

      const stillLogin = await this.isVisible(this.selectors.usuario, 2000);
      if (stillLogin) {
        logger.error('Login falhou — ainda na tela de autenticacao');
        return false;
      }

      logger.info('Login OK');
      await this.dismissOverlays();
      return true;
    } catch (error) {
      logger.error(`Erro no login: ${error instanceof Error ? error.message : error}`);
      return false;
    }
  }

  private async selectAutorizadorNoLogin(match: string, autorizadorMatch?: string): Promise<boolean> {
    const aut = this.page.locator(this.selectors.autorizador);

    for (let i = 0; i < 10; i++) {
      const visible = await aut.isVisible().catch(() => false);
      const count = visible ? await aut.locator('option').count() : 0;
      if (visible && count > 1) break;
      await sleep(1000);
    }

    if (!(await aut.isVisible().catch(() => false))) {
      logger.info('Autorizador nao exibido — tentando login direto');
      return true;
    }

    const local = this.page.locator(this.selectors.localAtendimento);
    if (await local.isVisible().catch(() => false)) {
      const localOpts = await local.locator('option').all();
      for (const opt of localOpts) {
        const text = ((await opt.textContent()) || '').trim();
        const value = (await opt.getAttribute('value')) || '';
        if (value && text.toUpperCase().includes(match.toUpperCase())) {
          await local.selectOption({ value });
          await sleep(1500);
          break;
        }
      }
    }

    const options = await aut.locator('option').all();
    const autMatch = autorizadorMatch || match;
    for (const opt of options) {
      const text = ((await opt.textContent()) || '').trim();
      const value = (await opt.getAttribute('value')) || '';
      if (value && text.toUpperCase().includes(autMatch.toUpperCase())) {
        logger.info(`Autorizador selecionado: ${text}`);
        await aut.selectOption({ value });
        await sleep(800);
        return true;
      }
    }

    for (const opt of options) {
      const text = ((await opt.textContent()) || '').trim();
      const value = (await opt.getAttribute('value')) || '';
      if (value && text.toUpperCase().includes(match.toUpperCase())) {
        logger.info(`Autorizador selecionado: ${text}`);
        await aut.selectOption({ value });
        await sleep(800);
        return true;
      }
    }

    // Osasco: aceita FATURAMENTO ou ATENDIMENTO DIMEG OSASCO
    if (/osasco/i.test(match)) {
      for (const opt of options) {
        const text = ((await opt.textContent()) || '').trim();
        const value = (await opt.getAttribute('value')) || '';
        if (value && /OSASCO/i.test(text)) {
          logger.info(`Autorizador selecionado (fallback Osasco): ${text}`);
          await aut.selectOption({ value });
          await sleep(800);
          return true;
        }
      }
    }

    logger.error(`Autorizador nao encontrado para: ${match}`);
    return false;
  }

  async selectUnidade(match: string): Promise<boolean> {
    const exec = this.page.locator(this.selectors.executor);
    if (!(await exec.isVisible().catch(() => false))) {
      logger.info('Executor/unidade no cabecalho nao visivel — seguindo com unidade padrao');
      return true;
    }

    const options = await exec.locator('option').all();
    const entries: { text: string; value: string }[] = [];
    for (const opt of options) {
      const text = ((await opt.textContent()) || '').trim();
      const value = (await opt.getAttribute('value')) || '';
      if (value) entries.push({ text, value });
    }

    if (!entries.length) {
      logger.info('Executor sem opcoes — seguindo com unidade padrao');
      return true;
    }

    if (entries.length === 1) {
      logger.info(`Unica unidade disponivel: ${entries[0].text}`);
      await exec.selectOption({ value: entries[0].value });
      await sleep(1500);
      return true;
    }

    for (const { text, value } of entries) {
      if (text.toUpperCase().includes(match.toUpperCase())) {
        logger.info(`Executor selecionado: ${text}`);
        await exec.selectOption({ value });
        await sleep(1500);
        return true;
      }
    }

    logger.warn(
      `Executor nao encontrado para "${match}". Opcoes: ${entries.map((e) => e.text).join(' | ')}`
    );
    return false;
  }

  async logout(): Promise<void> {
    const sair = this.page.locator('a, button, span').filter({ hasText: /^sair$/i }).first();
    if (await sair.isVisible().catch(() => false)) {
      await sair.click();
      await sleep(1500);
    }
  }

  /** O portal devolve Location em HTTP; a porta 80 recusa e o Chrome cai em chrome-error. */
  private async reopenAppHttps(): Promise<void> {
    const origin = this.appOrigin || 'https://1741prd-plano.cloudmv.com.br';
    const passo1 = `${origin}/mvautorizadorguias/guia/guia_passo1_form.jsp`;
    const home = `${origin}/mvautorizadorguias/`;

    await sleep(1500);
    logger.info(`Reabrindo app em HTTPS: ${passo1}`);
    await this.page.goto(passo1, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => {});
    await sleep(1500);

    if (this.page.url().startsWith('chrome-error://') || (await this.isVisible(this.selectors.usuario, 1500))) {
      logger.info(`Tentando home HTTPS: ${home}`);
      await this.page.goto(home, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => {});
      await sleep(1500);
    }
  }

  private async loginViaPost(usuario: string, senha: string): Promise<void> {
    const origin = this.appOrigin || 'https://1741prd-plano.cloudmv.com.br';
    const action = `${origin}/mvautorizadorguias/app/login/autentica`;
    try {
      const resp = await this.page.request.post(action, {
        form: {
          sistema: 'SOUL',
          usuario,
          senha,
          'estrutura-login-novo': 'true',
        },
        maxRedirects: 0,
        failOnStatusCode: false,
        timeout: 45000,
      });
      logger.info(`POST autentica status=${resp.status()} location=${resp.headers()['location'] || '(sem location)'}`);
    } catch (error) {
      logger.warn(`POST autentica falhou: ${error instanceof Error ? error.message : error}`);
    }

    await this.page.goto(`${origin}/mvautorizadorguias/guia/guia_passo1_form.jsp`, {
      waitUntil: 'domcontentloaded',
      timeout: 45000,
    }).catch(() => {});
    await sleep(1500);
  }
}
