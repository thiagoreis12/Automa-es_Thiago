"""Download de XMLs de lotes — 100% leitura, sem alterar a plataforma."""

from __future__ import annotations

import asyncio
import logging
import os
import re
from pathlib import Path
from urllib.parse import urljoin

from playwright.async_api import BrowserContext, Page

from .config import Settings
from .utils import download_folder, log_line, sanitize_filename

logger = logging.getLogger("feegow")


def _resolve_href(base_url: str, href: str) -> str:
    return urljoin(base_url, href)


def _parse_version(label: str) -> tuple[int, ...]:
    nums = re.findall(r"\d+", label or "")
    return tuple(int(n) for n in nums) if nums else (0,)


async def _get_default_option(linha) -> tuple[str, str] | None:
    btn = linha.locator("a.btn-warning[href*='.asp']").first
    if await btn.count():
        href = await btn.get_attribute("href") or ""
        label = (await btn.inner_text()).strip() or "padrao"
        if href:
            return href, label
    return None


async def _get_fallback_options(page: Page, linha, lote_id: str) -> list[tuple[str, str]]:
    """Versoes alternativas do dropdown (mais antigas), sem repetir o botao padrao."""
    options: list[tuple[str, str]] = []
    seen: set[str] = set()

    caret = linha.locator("i.fa-angle-down, i.icon-only").first
    if await caret.count():
        try:
            await caret.click(force=True)
            await page.wait_for_timeout(400)
        except Exception:
            logger.debug("Dropdown lote %s indisponivel", lote_id)

    opcoes = linha.locator("ul.dropdown-menu a[href*='.asp']")
    qtd = await opcoes.count()
    for i in range(qtd):
        opt = opcoes.nth(i)
        href = await opt.get_attribute("href") or ""
        label = (await opt.inner_text()).strip() or f"opcao{i}"
        if href and href not in seen:
            options.append((href, label))
            seen.add(href)

    options.sort(key=lambda x: _parse_version(x[1]), reverse=True)
    return options


async def _download_via_request(
    context: BrowserContext,
    url: str,
    destino: Path,
) -> None:
    response = await context.request.get(url)
    if not response.ok:
        raise RuntimeError(f"HTTP {response.status} ao baixar {url}")

    body = await response.body()
    if not body.strip().startswith(b"<"):
        raise RuntimeError("Resposta não parece XML")

    destino.parent.mkdir(parents=True, exist_ok=True)
    destino.write_bytes(body)


async def processar_lotes(
    page: Page,
    context: BrowserContext,
    settings: Settings,
    clinica_name: str,
    convenio: str,
    mes: str,
    ano: str,
    exec_log: Path,
) -> tuple[int, int]:
    linhas = page.locator("tr[lote-id]")
    total = await linhas.count()

    if total == 0:
        log_line(exec_log, f"[{clinica_name}|{convenio}|{mes}/{ano}] Nenhum lote na tela.")
        logger.info("[%s|%s|%s/%s] Nenhum lote encontrado.", clinica_name, convenio, mes, ano)
        return 0, 0

    baixados = 0
    erros = 0
    max_lotes = int(os.getenv("MAX_LOTES", "0") or "0")

    pasta = download_folder(clinica_name, convenio, settings.output_dir)
    pasta.mkdir(parents=True, exist_ok=True)

    for i in range(total):
        linha = linhas.nth(i)
        lote_id = await linha.get_attribute("lote-id") or f"idx{i}"

        try:
            celula_lote = linha.locator("td").first
            lote_vis = (await celula_lote.inner_text()).split("\n")[0].strip() if await celula_lote.count() else lote_id

            celula_mes = linha.locator("td").nth(4)
            mes_ref = (await celula_mes.inner_text()).strip().replace("/", "-") if await celula_mes.count() else f"{mes}-{ano}"

            padrao = await _get_default_option(linha)
            candidatos: list[tuple[str, str]] = [padrao] if padrao else []
            fallbacks_carregados = False

            baixou = False
            ultimo_erro: Exception | None = None
            tentativa = 0

            while tentativa < len(candidatos):
                href, versao = candidatos[tentativa]
                tentativa += 1
                try:
                    url = _resolve_href(settings.base_url, href)
                    versao_safe = sanitize_filename(versao.replace(".", "-"))
                    nome = f"{sanitize_filename(convenio)} - {sanitize_filename(lote_vis)} - {mes_ref} - {versao_safe}.xml"
                    destino = pasta / nome

                    if destino.exists() and destino.stat().st_size > 100:
                        logger.info("Lote %s já baixado, pulando: %s", lote_id, destino.name)
                        baixados += 1
                        baixou = True
                        break

                    await _download_via_request(context, url, destino)
                    baixados += 1
                    log_line(
                        exec_log,
                        f"[{clinica_name}|{convenio}|{mes}/{ano}] Lote {lote_id}: OK ({versao}) -> {destino}",
                    )
                    logger.info("Baixado lote %s (%s): %s", lote_id, versao, destino.name)
                    baixou = True
                    if max_lotes > 0 and baixados >= max_lotes:
                        return baixados, erros
                    break
                except Exception as exc:
                    ultimo_erro = exc
                    logger.warning(
                        "Lote %s versao %s falhou (%s) — tentando versao anterior...",
                        lote_id,
                        versao,
                        exc,
                    )
                    if not fallbacks_carregados:
                        candidatos.extend(await _get_fallback_options(page, linha, lote_id))
                        fallbacks_carregados = True

            if not candidatos and not padrao:
                raise RuntimeError("Nenhum link de download encontrado")

            if not baixou:
                raise ultimo_erro or RuntimeError("Falha em todas as versoes TISS")

        except Exception as exc:
            erros += 1
            log_line(exec_log, f"[{clinica_name}|{convenio}|{mes}/{ano}] Lote {lote_id}: ERRO -> {exc}")
            logger.error("Erro lote %s: %s", lote_id, exc)

        await asyncio.sleep(settings.delay_downloads)

    return baixados, erros
