"""Configurações — Feegow Guias por Lote (projeto separado do Faturamento)."""

from __future__ import annotations

import json
import os
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent

# Credenciais locais; se ausentes, tenta o .env do Feegow-Faturamento (sem alterar aquele projeto)
load_dotenv(ROOT / ".env")
if not os.getenv("FEEGOW_EMAIL"):
    sibling_env = ROOT.parent / "Feegow-Faturamento" / ".env"
    if sibling_env.exists():
        load_dotenv(sibling_env)


@dataclass
class JobConfig:
    clinica_id: str
    clinica_name: str
    unidade: str
    convenio: str


@dataclass
class Settings:
    email: str
    password: str
    headless: bool
    delay_downloads: float
    delay_searches: float
    anos: list[str]
    meses: list[str]
    convenios: list[str]
    clinica_id: str
    clinica_name: str
    jobs: list[JobConfig] = field(default_factory=list)
    periodos: list[tuple[str, str]] = field(default_factory=list)
    output_dir: Path = field(default_factory=lambda: ROOT / "downloads")
    log_dir: Path = field(default_factory=lambda: ROOT / "logs")
    storage_dir: Path = field(default_factory=lambda: ROOT / "storage")

    login_url: str = "https://app.feegow.com/main/?P=Login"
    lotes_url: str = "https://app.feegow.com/main/?P=tisslotes&Pers=1"
    base_url: str = "https://app.feegow.com/main/"


def _load_local_config() -> dict:
    path = ROOT / "config.local.json"
    if not path.exists():
        raise FileNotFoundError(
            f"Arquivo {path.name} não encontrado. Copie de config.local.example.json"
        )
    return json.loads(path.read_text(encoding="utf-8"))


def _build_periods(cfg: dict) -> tuple[list[str], list[str], list[tuple[str, str]]]:
    periodo = cfg.get("periodo") or {}
    inicio = str(periodo.get("inicio", "")).strip()
    fim = str(periodo.get("fim", "")).strip()
    periodos: list[tuple[str, str]] = []

    if inicio and fim and "-" in inicio and "-" in fim:
        ay, am = inicio.split("-", 1)
        by, bm = fim.split("-", 1)
        y, m = int(ay), int(am)
        y_end, m_end = int(by), int(bm)
        while (y, m) <= (y_end, m_end):
            periodos.append((str(y), str(m)))
            m += 1
            if m > 12:
                m = 1
                y += 1
        anos = sorted({p[0] for p in periodos})
        meses = sorted({p[1] for p in periodos}, key=int)
        return anos, meses, periodos

    anos = [str(a) for a in cfg.get("anos", [])]
    meses = [str(m) for m in cfg.get("meses", [])]
    for ano in anos:
        for mes in meses:
            periodos.append((ano, mes))
    return anos, meses, periodos


def _build_jobs(cfg: dict, clinica: dict) -> list[JobConfig]:
    convenios = list(cfg.get("convenios", []))
    return [
        JobConfig(
            clinica_id=str(clinica.get("id", "clinica")).lower(),
            clinica_name=str(clinica.get("name", "Clinica")),
            unidade=str(clinica.get("unidade", "")).strip(),
            convenio=c,
        )
        for c in convenios
    ]


def load_settings() -> Settings:
    cfg = _load_local_config()
    clinica = cfg.get("clinica") or {}
    cfg_anos, cfg_meses, cfg_periodos = _build_periods(cfg)
    jobs = _build_jobs(cfg, clinica)

    return Settings(
        email=os.getenv("FEEGOW_EMAIL", "").strip(),
        password=os.getenv("FEEGOW_PASSWORD", "").strip().strip('"').strip("'"),
        headless=os.getenv("HEADLESS", "true").lower() == "true",
        delay_downloads=float(os.getenv("DELAY_BETWEEN_DOWNLOADS", "1.5")),
        delay_searches=float(os.getenv("DELAY_BETWEEN_SEARCHES", "2.0")),
        anos=cfg_anos,
        meses=cfg_meses,
        convenios=list(cfg.get("convenios", [])),
        clinica_id=str(clinica.get("id", "clinica")).lower(),
        clinica_name=str(clinica.get("name", "Clinica")),
        jobs=jobs,
        periodos=cfg_periodos,
    )
