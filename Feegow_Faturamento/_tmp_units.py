import asyncio
import sys

sys.path.insert(0, ".")
from playwright.async_api import async_playwright

from src.config import load_settings
from src.login import create_context, ensure_logged_in, dismiss_notifications


async def unidade(page):
    return await page.evaluate(
        """() => {
          if (typeof userData !== 'undefined' && userData.nomeUnidade) return userData.nomeUnidade;
          const b = document.querySelector('b');
          const texts = Array.from(document.querySelectorAll('b, .sidebar-header, footer *'))
            .map(el => el.textContent.trim()).filter(t => /DIMEG|CLINICA|OSASCO|ITAPEVI/i.test(t));
          return texts.join(' | ');
        }"""
    )


async def main():
    settings = load_settings()
    async with async_playwright() as p:
        browser, context, page = await create_context(p, settings)
        await ensure_logged_in(page, context, settings)
        print("INICIAL:", await unidade(page))

        await page.wait_for_function("() => typeof abreModalUnidade === 'function'")
        await page.evaluate("abreModalUnidade(false)")
        await page.wait_for_timeout(2000)

        items = await page.evaluate(
            """() => Array.from(document.querySelectorAll('#modalCaixa a, #modalCaixa label, #modalCaixa input'))
                .map(el => ({
                  tag: el.tagName,
                  text: el.textContent.trim(),
                  href: el.getAttribute('href'),
                  onclick: el.getAttribute('onclick'),
                  type: el.getAttribute('type'),
                  value: el.getAttribute('value')
                }))"""
        )
        for x in items:
            if x["text"]:
                print(x)

        itapevi = page.locator("#modalCaixa").get_by_text("CLINICA DIMEG ITAPEVI", exact=False).first
        await itapevi.click()
        await page.wait_for_timeout(4000)
        print("APOS ITAPEVI:", await unidade(page))

        await page.evaluate("abreModalUnidade(false)")
        await page.wait_for_timeout(1500)
        osasco = page.locator("#modalCaixa").get_by_text("DIMEG OSASCO (Rua", exact=False).first
        await osasco.click()
        await page.wait_for_timeout(4000)
        print("APOS OSASCO:", await unidade(page))

        await browser.close()


asyncio.run(main())
