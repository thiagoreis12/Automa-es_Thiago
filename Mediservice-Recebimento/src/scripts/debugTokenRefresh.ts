/** Testa refresh do token OAuth do Mediservice. */
import { chromium } from 'playwright';
import * as path from 'path';

const SESSION = path.join(process.cwd(), '.session.gastroimagem.json');

async function main() {
  const browser = await chromium.launch({ headless: true });
  const page = await (await browser.newContext({ storageState: SESSION })).newPage();
  await page.goto(
    'https://www.mediservice.com.br/wps/portal/mediservice/mediservice/arealogada/credenciado/extratos/demonstrativo_pagamento_medico',
    { waitUntil: 'domcontentloaded' }
  );
  await page.waitForTimeout(5000);

  const result = await page.evaluate(async () => {
    const log: string[] = [];
    const raw = localStorage.getItem('privateStorage');
    if (!raw) return { ok: false, log: ['no storage'] };
    const storage = JSON.parse(raw);
    log.push(`before expired=${new Date().getTime() > new Date(storage.expiresIn).getTime() - 60000}`);

    const params = new URLSearchParams({ refresh: Date.now().toString() });
    const url = `/wps/PA_MAPS-ScriptSupport/application/v1/auth/private/refresh/token/mediservice?${params}`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ refreshToken: storage.refreshToken }),
    });
    log.push(`refresh http=${resp.status}`);
    const text = await resp.text();
    log.push(`body=${text.slice(0, 300)}`);
    if (!resp.ok) return { ok: false, log };

    const data = JSON.parse(text);
    const updated = data.jwt
      ? {
          url: storage.url,
          expiresIn: new Date(data.jwt.expiresIn || data.expiresIn).toJSON?.() || data.expiresIn,
          accessToken: data.jwt.accessToken,
          refreshToken: data.jwt.refreshToken,
        }
      : {
          url: storage.url,
          expiresIn: typeof data.expiresIn === 'string' ? data.expiresIn : new Date(Date.now() + (data.expiresIn || 3600) * 1000).toJSON(),
          accessToken: data.accessToken,
          refreshToken: data.refreshToken,
        };
    localStorage.setItem('privateStorage', JSON.stringify(updated));
    log.push(`after hasToken=${!!updated.accessToken}`);
    return { ok: true, log };
  });

  console.log(JSON.stringify(result, null, 2));
  await browser.close();
}

main().catch(console.error);
