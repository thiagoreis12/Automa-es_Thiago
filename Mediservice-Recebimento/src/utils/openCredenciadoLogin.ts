import type { Page } from 'playwright';
import { config } from '@config/index';
import { logger } from '@utils/logger';

const LOGIN_APP = 'login-credenciado-app';
const LOGIN_INPUT = 'input[formcontrolname="dsLogin"]';

function navTimeoutMs(): number {
  return config.browser.portalNavTimeout;
}

async function gotoWithRetry(page: Page, url: string, attempts = 4): Promise<void> {
  let lastErr: unknown;
  const timeout = navTimeoutMs();
  for (let i = 1; i <= attempts; i++) {
    try {
      logger.info(`Carregando portal (tentativa ${i}/${attempts}, timeout ${Math.round(timeout / 1000)}s)...`);
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout });
      return;
    } catch (err) {
      lastErr = err;
      logger.warn(`goto falhou (${i}/${attempts}): ${err instanceof Error ? err.message : err}`);
      await page.waitForTimeout(3000 * i);
    }
  }
  throw lastErr;
}

async function onLoginScreen(page: Page): Promise<boolean> {
  if (page.url().includes('/credenciado/login')) return true;
  return page.locator(LOGIN_APP).isVisible({ timeout: 3000 }).catch(() => false);
}

/**
 * Abre o login de credenciado pela home do portal (com fallback na URL direta).
 */
export async function openCredenciadoLogin(page: Page): Promise<void> {
  // URL direta costuma ser mais rápida que home → Credenciado (portal lento).
  try {
    await gotoWithRetry(page, config.urls.login, 3);
  } catch {
    logger.warn('Login direto falhou — tentando pela home do portal...');
    await gotoWithRetry(page, config.urls.portalHome, 3);
    if (!(await onLoginScreen(page))) {
      const credLink = page.getByRole('link', { name: /credenciado/i }).first();
      if (await credLink.isVisible({ timeout: navTimeoutMs() / 3 }).catch(() => false)) {
        logger.info('Portal home: clicando em Credenciado...');
        await credLink.click({ timeout: navTimeoutMs() / 2 });
        await page.waitForLoadState('domcontentloaded').catch(() => {});
      }
    }
    if (!(await onLoginScreen(page))) {
      await gotoWithRetry(page, config.urls.login, 2);
    }
  }

  logger.info('Aguardando formulário de login (portal pode demorar)...');
  await page.waitForSelector(LOGIN_INPUT, { timeout: navTimeoutMs() });

  const aceitarCookies = page.getByRole('button', { name: /aceitar cookies/i }).first();
  if (await aceitarCookies.isVisible({ timeout: 5000 }).catch(() => false)) {
    logger.info('Aceitando banner de cookies...');
    await aceitarCookies.click({ timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(500);
  }
}

/** Aguarda o botão Acessar habilitar (reCAPTCHA / validação Angular). */
export async function waitForAcessarEnabled(page: Page, timeoutMs = 90000): Promise<boolean> {
  const botao = page.locator('button:has-text("Acessar")').first();
  const inicio = Date.now();
  while (Date.now() - inicio < timeoutMs) {
    const disabled = await botao.getAttribute('disabled').catch(() => 'true');
    if (disabled === null) return true;
    await page.waitForTimeout(500);
  }
  return false;
}
