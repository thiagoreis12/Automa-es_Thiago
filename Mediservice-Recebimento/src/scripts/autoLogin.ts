import 'dotenv/config';
import * as path from 'path';
import { config } from '@config/index';
import { loadCompanies, getConfiguredCompanies, getCompanyById, type Company } from '@config/companies';
import { browserManager } from '@browser/BrowserManager';
import { logger, logSection, logSuccess } from '@utils/logger';

const LOGIN_SEL = 'input[formcontrolname="dsLogin"]';
const SENHA_SEL = 'input[formcontrolname="dsSenha"]';
const WAIT_APOS_CLIQUE_MS = 30 * 1000;
const POLL_MS = 1500;

function sessionFile(company: Company): string {
  return path.join(process.cwd(), `.session.${company.id}.json`);
}

async function tentarLogin(company: Company): Promise<boolean> {
  logSection(`Login automatico: ${company.name}`);
  try {
    const page = await browserManager.initialize({ headless: false });
    await page.goto(config.urls.login, { waitUntil: 'domcontentloaded', timeout: 60000 });

    const campoLogin = await page.waitForSelector(LOGIN_SEL, { timeout: 20000 }).catch(() => null);
    if (!campoLogin || !company.login || !company.password) {
      logger.error(`${company.name}: form de login nao apareceu ou sem credenciais.`);
      return false;
    }
    await page.fill(LOGIN_SEL, company.login);
    await page.fill(SENHA_SEL, company.password);
    logger.info('Usuario e senha preenchidos. Clicando Acessar...');

    const botao = page.locator('button:has-text("Acessar")').first();
    await botao.click({ timeout: 10000 });

    const inicio = Date.now();
    let logado = false;
    while (Date.now() - inicio < WAIT_APOS_CLIQUE_MS) {
      if (!page.url().includes('/login')) { logado = true; break; }
      await page.waitForTimeout(POLL_MS);
    }

    if (!logado) {
      logger.error(`${company.name}: login automatico nao concluiu (ainda em /login apos ${WAIT_APOS_CLIQUE_MS / 1000}s) — provavel rejeicao do reCAPTCHA invisivel.`);
      await browserManager.screenshot(`autologin-falhou-${company.id}.png`);
      return false;
    }

    logger.info(`Login OK: ${page.url()}`);
    await page.waitForTimeout(2000);
    await browserManager.saveStorageState(sessionFile(company));
    logSuccess(`${company.name}: sessao salva automaticamente.`);
    return true;
  } catch (error) {
    logger.error(`${company.name} - erro no login automatico: ${error instanceof Error ? error.message : error}`);
    return false;
  } finally {
    await browserManager.close();
  }
}

async function main(): Promise<void> {
  loadCompanies();
  const ids = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const companies = ids.length > 0
    ? ids.map((id) => getCompanyById(id)).filter((c): c is Company => !!c)
    : getConfiguredCompanies();

  const resultados: { company: Company; ok: boolean }[] = [];
  for (const company of companies) {
    const ok = await tentarLogin(company);
    resultados.push({ company, ok });
  }

  logger.info('─'.repeat(50));
  for (const r of resultados) {
    logger.info(`${r.company.name}: ${r.ok ? 'OK' : 'FALHOU'}`);
  }
}

main().catch((e) => logger.error(`Erro fatal: ${e instanceof Error ? e.stack : e}`));
