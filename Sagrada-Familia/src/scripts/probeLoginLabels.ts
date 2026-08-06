import 'dotenv/config';
import { browserManager } from '../browser/BrowserManager.js';

async function main(): Promise<void> {
  const page = await browserManager.init();
  try {
    await page.goto('https://3673prd-plano.cloudmv.com.br/mvautorizadorguias/', { waitUntil: 'domcontentloaded' });
    const labels = await page.evaluate(() =>
      Array.from(document.querySelectorAll('label, td, th, span, div')).filter((el) =>
        /usu|senha|local|atendente|prestador/i.test(el.textContent || '')
      ).slice(0, 30).map((el) => ({ tag: el.tagName, text: el.textContent?.trim().slice(0, 80) }))
    );
    console.log(JSON.stringify(labels, null, 2));
  } finally {
    await browserManager.close();
  }
}

main();
