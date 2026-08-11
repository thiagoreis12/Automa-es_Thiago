"""Explora seletor de unidades e convênios no Feegow."""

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

        print("\n=== URL ===")
        print(page.url)

        print("\n=== TEXTO UNIDADE / MENU (amostra) ===")
        for sel in (
            ".navbar",
            "#navbar",
            ".header",
            ".top-menu",
            "[class*='unidade' i]",
            "[class*='unit' i]",
            "select",
            ".select2-selection__rendered",
        ):
            loc = page.locator(sel).first
            if await loc.count() and await loc.is_visible():
                try:
                    txt = (await loc.inner_text()).strip()[:200]
                    if txt:
                        print(f"  [{sel}] {txt}")
                except Exception:
                    pass

        print("\n=== OPTIONS SELECT VISIVEIS ===")
        opts = await page.evaluate(
            """() => Array.from(document.querySelectorAll('select'))
                .map(s => ({
                  id: s.id, name: s.name,
                  options: Array.from(s.options).slice(0, 15).map(o => o.textContent.trim())
                }))"""
        )
        for o in opts:
            if o["options"]:
                print(f"  select#{o['id']} name={o['name']}: {o['options'][:8]}")

        print("\n=== LINKS COM OSASCO/ITAPEVI/UNIDADE ===")
        links = await page.evaluate(
            """() => Array.from(document.querySelectorAll('a, option, li, span'))
                .map(el => el.textContent.trim())
                .filter(t => /osasco|itapevi|unidade|trocar|cl[ií]nica|cajamar/i.test(t))
                .slice(0, 40)"""
        )
        for l in links:
            if l:
                print(f"  - {l}")

        await browser.close()


if __name__ == "__main__":
    asyncio.run(main())
