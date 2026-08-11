#!/usr/bin/env python3
"""
Feegow-Faturamento — Automação de download de XMLs de Lotes TISS
"""

from __future__ import annotations

import asyncio
import csv
import sys
from datetime import datetime
from pathlib import Path

from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))

from src.api_client import FeegowApiClient  # noqa: E402
from src.config import JobConfig, Settings, load_settings  # noqa: E402
from src.downloader import processar_lotes  # noqa: E402
from src.login import create_context, ensure_logged_in, switch_unidade  # noqa: E402
from src.lotes import go_to_lotes, selecionar_filtros_e_buscar  # noqa: E402
from src.utils import log_line, setup_logging  # noqa: E402


def _periodos(settings: Settings) -> list[tuple[str, str]]:
    if settings.periodos:
        return settings.periodos
    periodos: list[tuple[str, str]] = []
    for ano in settings.anos:
        for mes in settings.meses:
            periodos.append((ano, mes))
    return periodos


def _resolve_jobs(settings: Settings) -> list[JobConfig]:
    if settings.jobs:
        return settings.jobs
    return [
        JobConfig(
            clinica_id=settings.clinica_id,
            clinica_name=settings.clinica_name,
            unidade="",
            convenio=c,
        )
        for c in settings.convenios
    ]


async def main() -> None:
    settings = load_settings()
    run_id = datetime.now().strftime("%Y%m%d_%H%M%S")
    exec_log = settings.log_dir / f"execucao_{run_id}.log"
    resumo_csv = settings.log_dir / f"resumo_{run_id}.csv"
    erros_txt = settings.log_dir / f"erros_{run_id}.txt"

    logger = setup_logging(settings.log_dir)
    jobs = _resolve_jobs(settings)
    periodos = _periodos(settings)

    logger.info("=== Feegow Bot — lote completo ===")
    logger.info("Jobs: %s", len(jobs))
    logger.info("Periodos: %s meses (%s a %s)", len(periodos), periodos[0], periodos[-1])
    logger.info("Headless: %s", settings.headless)

    api = FeegowApiClient(settings)
    for job in jobs:
        api.validate_convenio_names([job.convenio])

    total_baixados = 0
    total_erros = 0
    resumo: list[list] = []
    falhas: list[str] = []
    unidade_atual = ""

    async with async_playwright() as p:
        browser, context, page = await create_context(p, settings)

        try:
            await ensure_logged_in(page, context, settings)

            for job in jobs:
                logger.info("--- %s | %s | unidade: %s ---", job.clinica_name, job.convenio, job.unidade)

                if job.unidade and job.unidade != unidade_atual:
                    await switch_unidade(page, job.unidade)
                    unidade_atual = job.unidade

                for ano, mes in periodos:
                    chave = f"{job.clinica_name} | {job.convenio} | {mes}/{ano}"
                    try:
                        await go_to_lotes(page, settings.lotes_url)
                        await selecionar_filtros_e_buscar(page, job.convenio, mes, ano)
                        baixados, erros = await processar_lotes(
                            page,
                            context,
                            settings,
                            job.clinica_name,
                            job.convenio,
                            mes,
                            ano,
                            exec_log,
                        )
                        total_baixados += baixados
                        total_erros += erros
                        resumo.append([job.clinica_name, job.convenio, mes, ano, baixados, erros])
                        if erros:
                            falhas.append(f"{chave}: {erros} erro(s) em lotes")
                    except Exception as exc:
                        total_erros += 1
                        msg = f"{chave}: ERRO GERAL — {exc}"
                        falhas.append(msg)
                        log_line(exec_log, msg)
                        logger.error(msg)
                        resumo.append([job.clinica_name, job.convenio, mes, ano, 0, "erro_geral"])

                    await asyncio.sleep(settings.delay_searches)

            await context.storage_state(path=str(ROOT / "storage" / f"session_{settings.clinica_id}.json"))

        finally:
            await browser.close()

    resumo_csv.parent.mkdir(parents=True, exist_ok=True)
    with open(resumo_csv, "w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow(["Clinica", "Convenio", "Mes", "Ano", "Baixados", "Erros"])
        writer.writerows(resumo)

    if falhas:
        erros_txt.write_text("\n".join(falhas), encoding="utf-8")

    logger.info("Concluído! Baixados: %s | Erros: %s", total_baixados, total_erros)
    logger.info("Log: %s", exec_log)
    logger.info("Resumo CSV: %s", resumo_csv)
    if falhas:
        logger.info("Erros detalhados: %s", erros_txt)
        logger.warning("=== RESUMO DE FALHAS (%s) ===", len(falhas))
        for f in falhas[:30]:
            logger.warning("  %s", f)
        if len(falhas) > 30:
            logger.warning("  ... e mais %s (veja %s)", len(falhas) - 30, erros_txt)


if __name__ == "__main__":
    asyncio.run(main())
