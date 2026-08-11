"""Utilitários de log e nomes de arquivo."""

from __future__ import annotations

import logging
import re
from datetime import datetime
from pathlib import Path


def setup_logging(log_dir: Path, level: str = "INFO") -> logging.Logger:
    log_dir.mkdir(parents=True, exist_ok=True)
    logger = logging.getLogger("feegow_guias")
    logger.setLevel(getattr(logging, level.upper(), logging.INFO))
    logger.handlers.clear()

    fmt = logging.Formatter("%(asctime)s | %(levelname)s | %(message)s", datefmt="%H:%M:%S")

    ch = logging.StreamHandler()
    ch.setFormatter(fmt)
    logger.addHandler(ch)

    fh = logging.FileHandler(log_dir / "app.log", encoding="utf-8")
    fh.setFormatter(fmt)
    logger.addHandler(fh)

    return logger


def sanitize_filename(text: str) -> str:
    text = (text or "").strip()
    text = re.sub(r'[\\/:*?"<>|]', "-", text)
    return text or "sem-nome"


def pasta_convenio(clinica_name: str, convenio: str, output_dir: Path) -> Path:
    nome = f"{clinica_name} - {convenio}"
    return output_dir / sanitize_filename(nome)


def pasta_lote(clinica_name: str, convenio: str, lote: str, output_dir: Path) -> Path:
    base = pasta_convenio(clinica_name, convenio, output_dir)
    return base / sanitize_filename(f"Lote_{lote}")


def log_line(path: Path, message: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "a", encoding="utf-8") as f:
        f.write(f"{datetime.now().isoformat(timespec='seconds')} | {message}\n")
