import 'reflect-metadata';
import { config } from '../config';
import { loadCompanies, getCompanyById } from '@config/companies';
import { logger } from '@utils/logger';
import { browserManager } from '../browser/BrowserManager.js';
import { LoginPage } from '@pages/LoginPage';
import { LoginService } from '@services/LoginService';

async function dismissOverlays(page: import('playwright').Page): Promise<void> {
  const actions = [
    'button:has-text("Aceitar cookies")',
    'button:has-text("Rejeitar cookies")',
    'button:has-text("Fechar")',
    '.bs-modal__close-btn',
    '[aria-label="Fechar"]',
    'button:has-text("×")',
  ];
  for (const sel of actions) {
    try {
      const el = page.locator(sel).first();
      if (await el.isVisible({ timeout: 1500 })) {
        await el.click();
        logger.info(`Overlay fechado: ${sel}`);
        await page.waitForTimeout(500);
      }
    } catch {
      /* ignore */
    }
  }
}

async function main(): Promise<void> {
  loadCompanies();
  const company = getCompanyById('Santa Casa Cruzeiro');
  if (!company) throw new Error('Empresa nao encontrada');

  const page = await browserManager.init();
  await browserManager.navigateTo(config.urls.login);
  await page.waitForLoadState('domcontentloaded');

  const loginService = new LoginService();
  if (!(await loginService.loginWithRetry(page, company))) throw new Error('Login falhou');

  await page.waitForTimeout(3000);
  await dismissOverlays(page);

  const info = await page.evaluate(() => {
    const texts = ['Faturamento', 'Analise', 'Análise', 'cortina', 'Conta Medica', 'Conta Médica'];
    const matches: Array<{ tag: string; text: string; class: string; href?: string }> = [];
    document.querySelectorAll('a, button, div, span, li').forEach((el) => {
      const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (!text || text.length > 120) return;
      if (texts.some((t) => text.toLowerCase().includes(t.toLowerCase()))) {
        matches.push({
          tag: el.tagName,
          text,
          class: (el as HTMLElement).className?.toString?.() || '',
          href: (el as HTMLAnchorElement).href || undefined,
        });
      }
    });

    const cortina = Array.from(document.querySelectorAll('[class*="cortina"]')).map((el) => ({
      tag: el.tagName,
      class: (el as HTMLElement).className,
      text: (el.textContent || '').trim().slice(0, 80),
    }));

    const menuButtons = Array.from(document.querySelectorAll('button')).slice(0, 30).map((b) => ({
      class: b.className,
      text: (b.textContent || '').trim().slice(0, 60),
      aria: b.getAttribute('aria-label'),
    }));

    return { matches: matches.slice(0, 40), cortina, menuButtons };
  });

  logger.info(`URL: ${page.url()}`);
  logger.info(`Matches:\n${JSON.stringify(info.matches, null, 2)}`);
  logger.info(`Cortina:\n${JSON.stringify(info.cortina, null, 2)}`);
  logger.info(`Buttons:\n${JSON.stringify(info.menuButtons, null, 2)}`);

  await browserManager.screenshot('probe-menu-santa-casa-cruzeiro.png');

  // Abrir menu hamburguer e listar links
  try {
    await page.click('button.bs-header__nav-toggle');
    await page.waitForTimeout(1500);
    const menuItems = await page.evaluate(() =>
      Array.from(document.querySelectorAll('a, button, li, span')).map((el) => ({
        tag: el.tagName,
        text: (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 100),
        class: (el as HTMLElement).className?.toString?.().slice(0, 80) || '',
        href: (el as HTMLAnchorElement).href || undefined,
      })).filter((x) => x.text && /fatur|analise|análise|conta|demonstr|financeiro/i.test(x.text))
    );
    logger.info(`Itens menu aberto:\n${JSON.stringify(menuItems, null, 2)}`);
    await browserManager.screenshot('probe-menu-open-santa-casa-cruzeiro.png');
  } catch (e) {
    logger.error(`Falha ao abrir menu: ${e}`);
  }

  // Tentar FAQ Financeiro
  try {
    const fin = page.locator('button:has-text("Financeiro")').first();
    if (await fin.isVisible({ timeout: 2000 })) {
      await fin.click();
      await page.waitForTimeout(2000);
      const finItems = await page.evaluate(() =>
        Array.from(document.querySelectorAll('a, button')).map((el) => ({
          text: (el.textContent || '').trim().slice(0, 100),
          href: (el as HTMLAnchorElement).href || undefined,
        })).filter((x) => x.text)
      );
      logger.info(`Apos Financeiro:\n${JSON.stringify(finItems.slice(0, 30), null, 2)}`);
      await browserManager.screenshot('probe-financeiro-santa-casa-cruzeiro.png');
    }
  } catch (e) {
    logger.error(`Falha FAQ Financeiro: ${e}`);
  }
}

main()
  .catch((e) => logger.error(String(e)))
  .finally(async () => browserManager.close());
