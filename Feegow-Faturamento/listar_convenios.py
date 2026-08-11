"""Lista convênios disponíveis na tela Administrar Lotes."""

import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from playwright.async_api import async_playwright

from src.config import load_settings
from src.login import create_context, ensure_logged_in, LOGIN_SELECTORS


async def main():
    settings = load_settings()
    async with async_playwright() as p:
        browser, context, page = await create_context(p, settings)
        await ensure_logged_in(page, context, settings)
        await page.goto(settings.lotes_url, wait_until="domcontentloaded")

        # Abre dropdown de convênio
        for sel in (".select2-selection", ".chosen-container"):
            loc = page.locator(sel).first
            if await loc.count() and await loc.is_visible():
                await loc.click()
                break

        await page.wait_for_timeout(800)
        opcoes = await page.locator(".select2-results__option, .chosen-results li").all_text_contents()
        print("\n=== CONVENIOS NO PORTAL ===")
        for o in opcoes:
            t = o.strip()
            if t:
                print(f"  - {t}")

        # Fallback: options em select hidden
        if not opcoes:
            opts = await page.evaluate(
                """() => Array.from(document.querySelectorAll('select option'))
                    .map(o => o.textContent.trim()).filter(Boolean)"""
            )
            for o in opts:
                print(f"  - {o}")

        await browser.close()


if __name__ == "__main__":
    asyncio.run(main())
