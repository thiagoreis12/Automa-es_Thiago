#!/usr/bin/env python3
"""
Feegow_Guias_Lote — Download das guias TISS por lote
(separado do Feegow_Faturamento, que baixa XMLs do lote).

Fluxo:
  Login → Administrar Lotes → Tipo=Todos → Convênio → Mês/Ano → Buscar
  → por lote: angle-down → "X guia(s) do lote" → salva arquivo na pasta do lote
"""

from __future__ import annotations

import asyncio
import sys
from datetime import datetime
from pathlib import Path

from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))

from src.config import JobConfig, Settings, load_settings  # noqa: E402
from src.guias import processar_guias_lotes  # noqa: E402
from src.login import create_context, ensure_logged_in, switch_unidade  # noqa: E402
from src.lotes import go_to_lotes, selecionar_filtros_e_buscar  # noqa: E402
from src.utils import setup_logging  # noqa: E402


def _periodos(settings: Settings) -> list[tuple[str, str]]:
    if settings.periodos:
        return settings.periodos
    return [(a, m) for a in settings.anos for m in settings.meses]


async def main() -> None:
    settings = load_settings()
    run_id = datetime.now().strftime("%Y%m%d_%H%M%S")
    exec_log = settings.log_dir / f"execucao_{run_id}.log"
    logger = setup_logging(settings.log_dir)
    jobs = settings.jobs or [
        JobConfig(
            clinica_id=settings.clinica_id,
            clinica_name=settings.clinica_name,
            unidade="",
            convenio=c,
        )
        for c in settings.convenios
    ]
    periodos = _periodos(settings)

    print("\n==================================================")
    print("  FEEGOW — GUIAS POR LOTE (TISS)")
    print("==================================================\n")
    logger.info("Jobs: %s | Períodos: %s", len(jobs), len(periodos))
    logger.info("Headless: %s", settings.headless)
    logger.info("Saída: %s", settings.output_dir)

    total_ok = 0
    total_err = 0
    todas_ext: set[str] = set()
    unidade_atual = ""

    async with async_playwright() as p:
        browser, context, page = await create_context(p, settings)
        try:
            await ensure_logged_in(page, context, settings)

            for job in jobs:
                if job.unidade and job.unidade != unidade_atual:
                    await switch_unidade(page, job.unidade)
                    unidade_atual = job.unidade

                await go_to_lotes(page, settings.lotes_url)

                for ano, mes in periodos:
                    await selecionar_filtros_e_buscar(page, job.convenio, mes, ano)
                    await page.wait_for_timeout(int(settings.delay_searches * 1000))

                    ok, err, exts = await processar_guias_lotes(
                        page,
                        context,
                        settings,
                        job.clinica_name,
                        job.convenio,
                        mes,
                        ano,
                        exec_log,
                    )
                    total_ok += ok
                    total_err += err
                    todas_ext.update(exts)

                    await go_to_lotes(page, settings.lotes_url)
        finally:
            await context.storage_state(
                path=str(settings.storage_dir / f"session_{settings.clinica_id}.json")
            )
            await browser.close()

    print("\n==================================================")
    print(f"  Concluido — Guias/arquivos: {total_ok} | Erros: {total_err}")
    if todas_ext:
        print(f"  Extensoes baixadas: {', '.join(sorted(todas_ext))}")
        if ".pdf" in todas_ext:
            print("  -> Formato principal: PDF")
        if ".zip" in todas_ext:
            print("  -> Tambem veio ZIP (varias guias empacotadas)")
        if ".xml" in todas_ext:
            print("  -> Tambem veio XML")
    print(f"  Pastas: {settings.output_dir}")
    print("==================================================\n")


if __name__ == "__main__":
    asyncio.run(main())
