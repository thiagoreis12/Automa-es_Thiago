"""Debug modal de unidades Feegow."""

import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from playwright.async_api import async_playwright

from src.config import load_settings
from src.login import create_context, ensure_logged_in, dismiss_notifications


async def main():
    settings = load_settings()
    async with async_playwright() as p:
        browser, context, page = await create_context(p, settings)
        await ensure_logged_in(page, context, settings)
        await page.goto(settings.lotes_url, wait_until="commit")
        await dismiss_notifications(page)

        data = await page.evaluate(
            """() => {
              const out = { scripts: [], links: [], modals: [] };
              for (const s of document.scripts) {
                const t = s.textContent || '';
                if (/unidade|Unidade|OSASCO|ITAPEVI/i.test(t)) {
                  const m = t.match(/function[^\\{]{0,80}unidade[^\\{]{0,200}/gi);
                  if (m) out.scripts.push(...m.slice(0, 5));
                }
              }
              for (const a of document.querySelectorAll('a[onclick*="nidade" i], a[href*="nidade" i], a[href*="Unidade" i]')) {
                out.links.push({
                  text: a.textContent.trim().slice(0, 120),
                  onclick: a.getAttribute('onclick'),
                  href: a.getAttribute('href')
                });
              }
              for (const el of document.querySelectorAll('[id*="Modal" i], [id*="modal" i]')) {
                if (/unidade/i.test(el.id)) out.modals.push(el.id);
              }
              return out;
            }"""
        )
        print("Modals:", data["modals"])
        print("Links:", data["links"][:20])
        print("Scripts:", data["scripts"][:10])

        # tenta abrir modal e capturar HTML
        await page.evaluate("typeof abreModalUnidade === 'function' && abreModalUnidade(false)")
        await page.wait_for_timeout(5000)

        modal_html = await page.evaluate(
            """() => {
              const els = Array.from(document.querySelectorAll('div')).filter(d =>
                d.style.display !== 'none' && d.offsetParent && /unidade|osasco|itapevi|dimeg/i.test(d.innerText)
              );
              return els.slice(0, 5).map(d => ({
                id: d.id, className: d.className.slice(0, 80),
                text: d.innerText.slice(0, 500)
              }));
            }"""
        )
        for m in modal_html:
            print("\n--- DIV ---")
            print(m)

        # Clicar DIMEG OSASCO se existir link
        osasco = page.locator("text=DIMEG OSASCO").first
        if await osasco.count():
            tag = await osasco.evaluate("el => el.tagName + ' ' + (el.getAttribute('onclick')||'') + ' ' + (el.getAttribute('href')||'')")
            print("\nDIMEG tag:", tag)

        await browser.close()


if __name__ == "__main__":
    asyncio.run(main())
