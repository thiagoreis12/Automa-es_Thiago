"""Download das guias TISS por lote via modal/iframe Guia*Print.asp."""

from __future__ import annotations

import logging
import os
import re
from pathlib import Path
from urllib.parse import urljoin

from playwright.async_api import BrowserContext, Page

from .config import Settings
from .utils import log_line, pasta_lote, sanitize_filename

logger = logging.getLogger("feegow_guias")


async def _fechar_modais(page: Page) -> None:
    for sel in (
        "#modal-table.in button.close",
        "#modal-table button.close",
        "#modal-table [data-dismiss='modal']",
        ".modal.in button.close",
        ".bootbox-close-button",
    ):
        btn = page.locator(sel).first
        try:
            if await btn.count() and await btn.is_visible():
                await btn.click(force=True)
                await page.wait_for_timeout(300)
        except Exception:
            pass
    try:
        await page.keyboard.press("Escape")
        await page.wait_for_timeout(200)
    except Exception:
        pass


async def _abrir_dropdown_lote(page: Page, linha) -> None:
    caret = linha.locator("i.fa-angle-down, i.far.fa-angle-down, i.icon-only").first
    if await caret.count():
        await caret.click(force=True)
        await page.wait_for_timeout(600)
        return
    btn = linha.locator("button.dropdown-toggle, a.dropdown-toggle").first
    if await btn.count():
        await btn.click(force=True)
        await page.wait_for_timeout(600)


async def _link_guias_lote(linha):
    for loc in (
        linha.locator("a[href*='guiaTISS']"),
        linha.locator("a:has-text('guia(s) do lote')"),
        linha.locator("ul.dropdown-menu a:has-text('guia')"),
    ):
        if await loc.count():
            return loc.first
    return None


def _guess_ext(content_type: str, body: bytes) -> str:
    ct = (content_type or "").lower()
    if "pdf" in ct or body[:4] == b"%PDF":
        return ".pdf"
    if "zip" in ct or body[:2] == b"PK":
        return ".zip"
    if "xml" in ct or body.lstrip()[:1] == b"<"[0:1] and b"<" in body[:200]:
        return ".xml"
    if b"<html" in body[:500].lower() or b"<!doctype" in body[:500].lower():
        return ".html"
    return ".bin"


async def _baixar_via_iframe(
    page: Page,
    context: BrowserContext,
    pasta: Path,
    lote: str,
    base_url: str,
) -> Path:
    """Aguarda modal com iframe GuiaTISS e baixa o conteúdo."""
    await page.wait_for_selector("#modal-table iframe#GuiaTISS, #modal-table iframe[name='GuiaTISS']", timeout=30000)
    await page.wait_for_timeout(1000)

    iframe = page.locator("#modal-table iframe#GuiaTISS, #modal-table iframe[name='GuiaTISS']").first
    src = await iframe.get_attribute("src") or ""
    if not src:
        raise RuntimeError("Iframe GuiaTISS sem src")

    url = urljoin(base_url, src)
    logger.info("    Iframe: %s", url)

    # 1) Request autenticado
    pasta.mkdir(parents=True, exist_ok=True)

    resp = await context.request.get(url)
    body = await resp.body()
    ct = resp.headers.get("content-type", "")
    ext = _guess_ext(ct, body)

    # PDF/ZIP binário direto
    if ext in (".pdf", ".zip") and len(body) > 100:
        dest = pasta / sanitize_filename(f"guias_lote_{lote}{ext}")
        dest.write_bytes(body)
        return dest

    # GuiaConsultaPrint.asp devolve HTML de impressão → gera PDF
    print_page = await context.new_page()
    try:
        await print_page.goto(url, wait_until="networkidle", timeout=90000)
        await print_page.wait_for_timeout(2000)
        dest = pasta / sanitize_filename(f"guias_lote_{lote}.pdf")
        await print_page.pdf(path=str(dest), format="A4", print_background=True)
        if dest.exists() and dest.stat().st_size > 500:
            return dest
        raise RuntimeError("PDF gerado vazio")
    finally:
        await print_page.close()


async def processar_guias_lotes(
    page: Page,
    context: BrowserContext,
    settings: Settings,
    clinica_name: str,
    convenio: str,
    mes: str,
    ano: str,
    exec_log: Path,
) -> tuple[int, int, list[str]]:
    await _fechar_modais(page)
    linhas = page.locator("tr[lote-id]")
    total = await linhas.count()

    if total == 0:
        msg = f"[{clinica_name}|{convenio}|{mes}/{ano}] Nenhum lote na tela."
        log_line(exec_log, msg)
        logger.info(msg)
        return 0, 0, []

    max_lotes = int(os.getenv("MAX_LOTES", "0") or "0")
    baixados = 0
    erros = 0
    extensoes: set[str] = set()

    logger.info(
        "[%s|%s|%s/%s] %s lote(s) — baixando guias...",
        clinica_name,
        convenio,
        mes,
        ano,
        total,
    )

    for i in range(total):
        if max_lotes and i >= max_lotes:
            logger.info("MAX_LOTES=%s — interrompendo.", max_lotes)
            break

        linhas = page.locator("tr[lote-id]")
        if i >= await linhas.count():
            break

        linha = linhas.nth(i)
        lote_id = await linha.get_attribute("lote-id") or f"idx{i}"

        try:
            celula = linha.locator("td").first
            lote_vis = (
                (await celula.inner_text()).split("\n")[0].strip()
                if await celula.count()
                else lote_id
            )
            m = re.search(r"\d+", lote_vis)
            lote_nome = m.group(0) if m else lote_vis
            pasta = pasta_lote(clinica_name, convenio, lote_nome, settings.output_dir)

            logger.info("  Lote %s (%s/%s)", lote_nome, i + 1, total)
            await _fechar_modais(page)
            await _abrir_dropdown_lote(page, linha)
            link = await _link_guias_lote(linha)
            if not link:
                raise RuntimeError("Link guiaTISS / 'guia(s) do lote' nao encontrado")

            texto = (await link.inner_text()).strip().replace("\n", " ")
            logger.info("    Clicando: %s", texto)
            await link.click(force=True)

            caminho = await _baixar_via_iframe(
                page, context, pasta, lote_nome, settings.base_url
            )
            ext = caminho.suffix.lower() or "(sem)"
            extensoes.add(ext)
            logger.info("    Salvo (%s): %s (%s bytes)", ext, caminho.name, caminho.stat().st_size)
            log_line(
                exec_log,
                f"[{clinica_name}|{convenio}|{mes}/{ano}|lote={lote_nome}] OK {caminho.name} ({ext})",
            )
            baixados += 1
            await _fechar_modais(page)
            await page.wait_for_timeout(int(settings.delay_downloads * 1000))

        except Exception as e:
            erros += 1
            logger.error("  Erro lote %s: %s", lote_id, e)
            log_line(
                exec_log,
                f"[{clinica_name}|{convenio}|{mes}/{ano}|lote={lote_id}] ERRO {e}",
            )
            await _fechar_modais(page)

    return baixados, erros, sorted(extensoes)
