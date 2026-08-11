"""Probe: modalGuiaTISS após clicar em guia(s) do lote."""
from __future__ import annotations

import asyncio
import sys
from pathlib import Path

from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))

from src.config import load_settings
from src.login import create_context, ensure_logged_in, switch_unidade
from src.lotes import go_to_lotes, selecionar_filtros_e_buscar


async def main() -> None:
    settings = load_settings()
    # força visivel no create via env ja setado
    job = settings.jobs[0]
    ano, mes = settings.periodos[0]

    async with async_playwright() as p:
        browser, context, page = await create_context(p, settings)
        try:
            await ensure_logged_in(page, context, settings)
            if job.unidade:
                await switch_unidade(page, job.unidade)
            await go_to_lotes(page, settings.lotes_url)
            await selecionar_filtros_e_buscar(page, job.convenio, mes, ano)

            linha = page.locator("tr[lote-id]").first
            await linha.locator("i.fa-angle-down, i.icon-only").first.click(force=True)
            await page.wait_for_timeout(500)
            link = linha.locator("a[href*='guiaTISS']").first
            href = await link.get_attribute("href")
            print("href:", href)

            await link.click(force=True)
            await page.wait_for_selector("#modal-table.in, #modal-table.show, .modal.in", timeout=20000)
            await page.wait_for_timeout(1500)

            modal = page.locator("#modal-table").first
            html = await modal.inner_html()
            logs = ROOT / "logs"
            logs.mkdir(exist_ok=True)
            (logs / "modal_guia.html").write_text(html, encoding="utf-8")
            print("modal saved, len", len(html))

            # links e botoes uteis
            info = await page.evaluate(
                """() => {
                  const root = document.querySelector('#modal-table') || document.body;
                  const links = [...root.querySelectorAll('a, button, input[type=button], img')].map(el => ({
                    tag: el.tagName,
                    text: (el.innerText || el.title || el.alt || '').trim().slice(0, 80),
                    href: el.getAttribute('href') || '',
                    onclick: (el.getAttribute('onclick') || '').slice(0, 120),
                    src: el.getAttribute('src') || '',
                    cls: el.className
                  }));
                  return links.filter(x => x.text || x.href || x.onclick || /pdf|print|download|xml|zip/i.test(x.src+x.cls));
                }"""
            )
            for row in info[:40]:
                print(row)

            await page.screenshot(path=str(logs / "probe_modal.png"), full_page=True)
            print("screenshot ok")
            await page.wait_for_timeout(3000)
        finally:
            await browser.close()


if __name__ == "__main__":
    asyncio.run(main())
