"""Navegação e filtros na tela Administrar Lotes — somente leitura."""

from __future__ import annotations

import logging

from playwright.async_api import Page, TimeoutError as PWTimeout

logger = logging.getLogger("feegow")


from .login import dismiss_notifications


async def _dismiss_blocking_modals(page: Page) -> None:
    """Fecha modais que bloqueiam cliques (ex.: guia TISS aberta por engano)."""
    for sel in (
        "#modal-table.in button.close",
        "#modal-table.in [data-dismiss='modal']",
        "#modal-table.in .close",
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
    """Abre a tela Administrar Lotes; evita goto duplicado se já estiver nela."""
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
    """Seleciona convênio — preferência pelo select nativo (evita modal/select2)."""
    await _dismiss_blocking_modals(page)

    select = page.locator("select#ConvenioID")
    if await select.count():
        try:
            await select.select_option(label=convenio)
            await page.wait_for_timeout(300)
            return
        except Exception:
            pass

    selectors_open = [
        ".select2-selection",
        ".chosen-container",
        "span.select2-selection",
        "[aria-labelledby*='convenio' i]",
    ]

    opened = False
    for sel in selectors_open:
        loc = page.locator(sel).first
        if await loc.count() > 0 and await loc.is_visible():
            await loc.click(force=True)
            opened = True
            break

    if not opened:
        # Fallback: label próximo ao campo de convênio
        label = page.locator("label:has-text('Convênio'), label:has-text('Convenio')").first
        if await label.count() > 0:
            await label.click()
            opened = True

    if not opened:
        raise RuntimeError(
            f"Não encontrei o seletor de convênio na tela. "
            f"Rode com HEADLESS=false e ajuste em src/lotes.py."
        )

    await page.wait_for_timeout(400)

    search_selectors = [
        ".select2-search__field",
        ".chosen-search input",
        "input.select2-search__field",
    ]
    for sel in search_selectors:
        box = page.locator(sel).first
        if await box.count() > 0 and await box.is_visible():
            await box.fill(convenio)
            await page.wait_for_timeout(500)
            break

    option_selectors = [
        f".select2-results__option:has-text('{convenio}')",
        f".chosen-results li:has-text('{convenio}')",
        f"li.select2-results__option >> text={convenio}",
    ]

    for sel in option_selectors:
        opt = page.locator(sel).first
        try:
            await opt.wait_for(state="visible", timeout=5000)
            await opt.click()
            return
        except PWTimeout:
            continue

    # Fallback: primeira opcao que contenha o texto (ignora acentos/case)
    partial = await page.evaluate(
        """(term) => {
          const norm = (s) => (s || '').normalize('NFD').replace(/\\p{Diacritic}/gu, '').toLowerCase();
          const alvo = norm(term);
          const nodes = document.querySelectorAll('.select2-results__option, .chosen-results li, select#ConvenioID option');
          for (const node of nodes) {
            const txt = norm(node.textContent);
            if (txt && (txt.includes(alvo) || alvo.includes(txt))) return node.textContent.trim();
          }
          return null;
        }""",
        convenio,
    )
    if partial and partial != convenio:
        logger.info("Convênio parcial: '%s' -> '%s'", convenio, partial)
        select = page.locator("select#ConvenioID")
        if await select.count():
            try:
                await select.select_option(label=partial)
                await page.wait_for_timeout(300)
                return
            except Exception:
                pass
        opt = page.locator(f".select2-results__option:has-text('{partial}')").first
        if await opt.count():
            await opt.click()
            return

    raise RuntimeError(f"Convênio '{convenio}' não encontrado no dropdown.")


async def selecionar_filtros_e_buscar(page: Page, convenio: str, mes: str, ano: str) -> None:
    logger.info("Buscando: convênio=%s | mês=%s | ano=%s", convenio, mes, ano)

    await _dismiss_blocking_modals(page)
    await dismiss_notifications(page)
    await page.select_option("select#T", "Todos")
    await _select_convenio(page, convenio)
    await page.select_option("select[name='Mes']", mes)
    await page.select_option("select[name='Ano']", ano)

    await page.locator("button:has-text('Buscar')").click(force=True)
    await page.wait_for_load_state("domcontentloaded")
    await page.wait_for_timeout(2000)

    # Aguarda linhas de lote visíveis (pode ser zero resultados)
    try:
        await page.locator("tr[lote-id]").first.wait_for(state="attached", timeout=25000)
    except PWTimeout:
        logger.info("Nenhuma linha tr[lote-id] após busca — pode não haver lotes neste período.")
