/**
 * Teste rápido: login + confirmação na home (sem download).
 * Uso: COMPANIES_FILE=companies.pronto-baby.local.json npx tsx src/scripts/testPortalLogins.ts
 */
import { browserManager } from '../browser/BrowserManager.js';
import { config } from '../config/index.js';
import { getAllCompanies, loadCompanies } from '../config/companies.js';
import { LoginService } from '../services/LoginService.js';
import { HomePage } from '../pages/HomePage.js';

async function main(): Promise<void> {
  loadCompanies();
  const companies = getAllCompanies();
  if (!companies.length) {
    console.error('Nenhuma empresa no arquivo de credenciais.');
    process.exit(1);
  }

  console.log(`Testando login: ${companies.map((c) => c.id).join(', ')}\n`);

  await browserManager.init();
  const lines: string[] = [];

  try {
    for (let i = 0; i < companies.length; i++) {
      const company = companies[i];
      try {
        if (i > 0) {
          await browserManager.resetContext();
        }

        const page = browserManager.getPage();
        await page.goto(config.urls.login, { waitUntil: 'domcontentloaded' });

        const loginService = new LoginService(page);
        const loginOk = await loginService.loginWithRetry(company, 1);

        if (!loginOk) {
          lines.push(`${company.id}\tFALHA\tlogin rejeitado ou erro no formulário`);
          continue;
        }

        const homePage = new HomePage(page);
        await homePage.fecharAvisos();
        const logado = await homePage.verificarLogado();
        const dados = logado ? await homePage.getDadosPrestador() : null;

        if (logado && dados?.nome) {
          lines.push(
            `${company.id}\tOK\t${dados.nome.trim()} | código ${dados.codigo} | CNES ${dados.cnes || '-'}`
          );
        } else {
          lines.push(`${company.id}\tPARCIAL\tlogin sem confirmação na home`);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        lines.push(`${company.id}\tFALHA\t${msg}`);
        try {
          await browserManager.resetContext();
        } catch {
          // ignora falha ao resetar contexto
        }
      }
    }
  } finally {
    await browserManager.close();
  }

  console.log('\n=== Resumo login SulAmérica ===');
  for (const line of lines) {
    console.log(line.replace(/\t/g, ' | '));
  }

  const failed = lines.filter((l) => !l.includes('\tOK\t'));
  process.exit(failed.length ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
