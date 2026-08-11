# -*- coding: utf-8 -*-
"""Lista unidades e convenios no Feegow (para configurar INEP)."""

import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from playwright.async_api import async_playwright

from src.config import load_settings
from src.login import create_context, ensure_logged_in, dismiss_notifications, switch_unidade


async def listar_convenios(page) -> list[str]:
    for sel in (".select2-selection", ".chosen-container", "select#T + .select2"):
        loc = page.locator(sel).first
        if await loc.count() and await loc.is_visible():
            await loc.click()
            break
    await page.wait_for_timeout(800)
    opcoes = await page.locator(".select2-results__option, .chosen-results li").all_text_contents()
    if not opcoes:
        opcoes = await page.evaluate(
            """() => Array.from(document.querySelectorAll('select#T option, select option'))
                .map(o => o.textContent.trim()).filter(Boolean)"""
        )
    return [o.strip() for o in opcoes if o.strip()]


async def main() -> None:
    settings = load_settings()
    async with async_playwright() as p:
        browser, context, page = await create_context(p, settings)
        await ensure_logged_in(page, context, settings)
        await page.goto(settings.lotes_url, wait_until="commit")
        await dismiss_notifications(page)

        await page.evaluate("typeof abreModalUnidade === 'function' && abreModalUnidade(false)")
        await page.wait_for_selector("#modalCaixa", timeout=15000)
        unidades = await page.locator("#modalCaixa a").all_text_contents()
        print("\n=== UNIDADES ===")
        for u in unidades:
            t = u.strip()
            if t:
                print(f"  - {t}")

        alvo = next(
            (u.strip() for u in unidades if "iep" in u.lower() or "inep" in u.lower() or "pronto" in u.lower()),
            "",
        )
        if not alvo:
            print("\nNenhuma unidade IEP/INEP encontrada - listando convenios da unidade atual.")
        else:
            print(f"\n=== Trocando para: {alvo} ===")
            await switch_unidade(page, alvo)

        await page.goto(settings.lotes_url, wait_until="domcontentloaded")
        await dismiss_notifications(page)
        convenios = await listar_convenios(page)
        print("\n=== CONVENIOS ===")
        for c in convenios:
            print(f"  - {c}")

        await browser.close()


if __name__ == "__main__":
    asyncio.run(main())
