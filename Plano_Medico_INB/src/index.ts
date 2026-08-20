import { browserManager } from './browser/BrowserManager.js';
import { config, garantirPastas } from './config/index.js';
import { LoginPage } from './pages/LoginPage.js';
import { executarDownloads } from './services/DownloadService.js';
import { logger } from './utils/logger.js';

async function main() {
  garantirPastas();
  logger.info(`=== Plano Medico INB — ${config.clinica} ===`);

  const page = await browserManager.init();
  const context = browserManager.getContext();
  if (!context) throw new Error('Contexto do navegador indisponivel');

  try {
    const login = new LoginPage(page);
    await login.login();
    await executarDownloads(page, context);
    logger.info('Execucao concluida com sucesso');
  } catch (err) {
    logger.error(String(err));
    await browserManager.screenshot('erro-inb');
    process.exitCode = 1;
  } finally {
    await browserManager.close();
  }
}

main();
