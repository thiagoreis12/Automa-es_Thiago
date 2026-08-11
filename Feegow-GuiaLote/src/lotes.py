"""Filtros na tela Administrar Lotes."""

from __future__ import annotations

import logging

from playwright.async_api import Page, TimeoutError as PWTimeout

from .login import dismiss_notifications

logger = logging.getLogger("feegow_guias")


async def _dismiss_blocking_modals(page: Page) -> None:
    for sel in (
        "#modal-table.in button.close",
        "#modal-table.in [data-dismiss='modal']",
        ".modal.in button.close",
        ".modal.in [data-dismiss='modal']",
    ):
        btn = page.locator(sel).first
        try:
            if await btn.count() and await btn.is_visible():
                await btn.click(force=True)
                await page.wait_for_timeout(400)
        except Exception:
            pass
    try:
        await page.keyboard.press("Escape")
        await page.wait_for_timeout(200)
    except Exception:
        pass


async def go_to_lotes(page: Page, lotes_url: str) -> None:
    tipo = page.locator("select#T")
    if "tisslotes" in page.url and await tipo.count() > 0:
        await dismiss_notifications(page)
        await page.wait_for_timeout(400)
        return

    await page.goto(lotes_url, wait_until="commit", timeout=90000)
    await dismiss_notifications(page)
    await page.wait_for_selector("select#T", timeout=45000)
    await page.wait_for_timeout(800)


async def _select_convenio(page: Page, convenio: str) -> None:
    await _dismiss_blocking_modals(page)

    select = page.locator("select#ConvenioID")
    if await select.count():
        try:
            await select.select_option(label=convenio)
            await page.wait_for_timeout(300)
            return
        except Exception:
            pass

    # Select2 (como no fluxo que você descreveu)
    opened = False
    for sel in (
        "#select2-ConvenioID-container",
        "span.select2-selection__rendered#select2-ConvenioID-container",
        ".select2-selection",
        "span.select2-selection",
    ):
        loc = page.locator(sel).first
        if await loc.count() > 0 and await loc.is_visible():
            await loc.click(force=True)
            opened = True
            break

    if not opened:
        raise RuntimeError("Seletor de convênio não encontrado.")

    await page.wait_for_timeout(400)
    box = page.locator(".select2-search__field, input.select2-search__field").first
    if await box.count() and await box.is_visible():
        await box.fill(convenio)
        await page.wait_for_timeout(500)

    opt = page.locator(f".select2-results__option:has-text('{convenio}')").first
    try:
        await opt.wait_for(state="visible", timeout=5000)
        await opt.click()
        return
    except PWTimeout:
        pass

    partial = await page.evaluate(
        """(term) => {
          const norm = (s) => (s || '').normalize('NFD').replace(/\\p{Diacritic}/gu, '').toLowerCase();
          const alvo = norm(term);
          const nodes = document.querySelectorAll('.select2-results__option, select#ConvenioID option');
          for (const node of nodes) {
            const txt = norm(node.textContent);
            if (txt && (txt.includes(alvo) || alvo.includes(txt))) return node.textContent.trim();
          }
          return null;
        }""",
        convenio,
    )
    if partial:
        opt2 = page.locator(f".select2-results__option:has-text('{partial}')").first
        if await opt2.count():
            await opt2.click()
            return
        if await select.count():
            await select.select_option(label=partial)
            return

    raise RuntimeError(f"Convênio '{convenio}' não encontrado.")


async def selecionar_filtros_e_buscar(page: Page, convenio: str, mes: str, ano: str) -> None:
    logger.info("Buscando: convênio=%s | mês=%s | ano=%s", convenio, mes, ano)
    await _dismiss_blocking_modals(page)
    await dismiss_notifications(page)

    # Tipo de guias = Todos
    await page.select_option("select#T", "Todos")
    await _select_convenio(page, convenio)
    await page.select_option("select[name='Mes']", mes)
    await page.select_option("select[name='Ano']", ano)

    await page.locator("button:has-text('Buscar')").click(force=True)
    await page.wait_for_load_state("domcontentloaded")
    await page.wait_for_timeout(2000)

    try:
        await page.locator("tr[lote-id]").first.wait_for(state="attached", timeout=25000)
    except PWTimeout:
        logger.info("Nenhum lote na tela após busca.")
