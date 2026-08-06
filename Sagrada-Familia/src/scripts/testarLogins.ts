import 'dotenv/config';
import { loadOperadoras } from '../config/companies.js';
import { browserManager } from '../browser/BrowserManager.js';
import { LoginPage } from '../pages/LoginPage.js';
import { logger, logHeader } from '../utils/logger.js';

async function main(): Promise<void> {
  logHeader('Teste de login — Santa Casa / Sagrada Familia');

  const operadoras = loadOperadoras().filter((o) => o.usuario && o.senha);
  if (!operadoras.length) {
    logger.error('Nenhuma operadora com credenciais configuradas');
    process.exit(1);
  }

  let falhas = 0;

  for (const op of operadoras) {
    if (!op.portalUrl) {
      logger.error(`portalUrl nao configurada para ${op.name}`);
      falhas++;
      continue;
    }

    for (const u of op.unidades) {
      logger.info(`\nTestando ${op.name} / ${u.id} (${op.portalUrl})...`);
      const page = await browserManager.init();
      try {
        await page.goto(op.portalUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
        const login = new LoginPage(page);
        const ok = await login.performLogin(op.usuario, op.senha, u);
        logger.info(`  Login ${u.id}: ${ok ? 'OK' : 'FALHA'}`);
        if (!ok) {
          falhas++;
          await browserManager.screenshot(`login-falha-${op.id}-${u.id}`);
        }
      } finally {
        await browserManager.close();
      }
    }
  }

  process.exit(falhas ? 1 : 0);
}

main().catch((e) => {
  logger.error(String(e));
  process.exit(1);
});
