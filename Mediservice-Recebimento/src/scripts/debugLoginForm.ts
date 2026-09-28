import { browserManager } from '@browser/BrowserManager';
import { openCredenciadoLogin } from '@utils/openCredenciadoLogin.js';
import * as fs from 'fs';
import * as path from 'path';

async function main() {
  const page = await browserManager.initialize({ headless: true });
  await openCredenciadoLogin(page);
  const dir = path.join(process.cwd(), 'screenshots');
  fs.mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, 'debug-login-form.png'), fullPage: true });

  const info = await page.evaluate(() => {
    const imgs = [...document.querySelectorAll('img')].map((img) => ({
      w: img.getAttribute('width'),
      srcLen: (img.getAttribute('src') || '').length,
      alt: img.getAttribute('alt')
    }));
    const recaptcha = document.querySelector('iframe[src*="recaptcha"]') != null;
    const captchaInput = document.querySelector('input[formcontrolname="dsCaptcha"]') != null;
    const btn = document.querySelector('button.bs-button--secondary');
    return {
      url: location.href,
      imgs,
      recaptcha,
      captchaInput,
      btnDisabled: btn?.hasAttribute('disabled') ?? null,
      bodySnippet: document.body.innerText.slice(0, 800)
    };
  });
  console.log(JSON.stringify(info, null, 2));
  await browserManager.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
