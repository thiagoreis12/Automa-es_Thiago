"""Configurações do bot Feegow."""

from __future__ import annotations

import json
import os
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / ".env")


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
    api_token: str | None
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
    api_base: str = "https://api.feegow.com/v1/api"


def _load_local_config() -> dict:
    filename = os.getenv("FEEGOW_CONFIG", "").strip() or "config.local.json"
    path = ROOT / filename
    if not path.exists():
        example = ROOT / "config.local.example.json"
        raise FileNotFoundError(
            f"Arquivo {path.name} não encontrado.\n"
            f"Crie a partir de {example.name} e preencha convênios/anos/meses."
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
    raw_jobs = cfg.get("jobs")
    if raw_jobs:
        jobs: list[JobConfig] = []
        for item in raw_jobs:
            c = item.get("clinica") or {}
            jobs.append(
                JobConfig(
                    clinica_id=str(c.get("id", "clinica")).lower(),
                    clinica_name=str(c.get("name", "Clinica")),
                    unidade=str(item.get("unidade", "")).strip(),
                    convenio=str(item.get("convenio", "")).strip(),
                )
            )
        return jobs

    convenios = list(cfg.get("convenios", []))
    if not convenios:
        return []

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

    anos_env = os.getenv("ANOS", "").strip()
    meses_env = os.getenv("MESES", "").strip()

    clinica = cfg.get("clinica") or {}
    cfg_anos, cfg_meses, cfg_periodos = _build_periods(cfg)
    jobs = _build_jobs(cfg, clinica)

    anos_env = [a.strip() for a in anos_env.split(",") if a.strip()] if anos_env else cfg_anos
    meses_env = [m.strip() for m in meses_env.split(",") if m.strip()] if meses_env else cfg_meses

    periodos = cfg_periodos
    if anos_env != cfg_anos or meses_env != cfg_meses:
        periodos = [(a, m) for a in anos_env for m in meses_env]

    return Settings(
        email=os.getenv("FEEGOW_EMAIL", "").strip(),
        password=os.getenv("FEEGOW_PASSWORD", "").strip(),
        api_token=os.getenv("FEEGOW_API_TOKEN", "").strip() or None,
        headless=os.getenv("HEADLESS", "true").lower() == "true",
        delay_downloads=float(os.getenv("DELAY_BETWEEN_DOWNLOADS", "1.5")),
        delay_searches=float(os.getenv("DELAY_BETWEEN_SEARCHES", "2.0")),
        anos=anos_env,
        meses=meses_env,
        convenios=list(cfg.get("convenios", [])),
        clinica_id=str(clinica.get("id", "clinica")).lower(),
        clinica_name=str(clinica.get("name", "Clinica")),
        jobs=jobs,
        periodos=periodos,
        output_dir=(
            Path(os.getenv("DOWNLOADS_DIR", "").strip())
            if os.getenv("DOWNLOADS_DIR", "").strip()
            and Path(os.getenv("DOWNLOADS_DIR", "").strip()).is_absolute()
            else ROOT / (os.getenv("DOWNLOADS_DIR", "").strip() or "downloads")
        ),
    )
