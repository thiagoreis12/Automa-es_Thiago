"""Utilitários de log e nomes de arquivo."""

from __future__ import annotations

import logging
import os
import re
import unicodedata
from datetime import datetime
from pathlib import Path


def setup_logging(log_dir: Path, level: str = "INFO") -> logging.Logger:
    log_dir.mkdir(parents=True, exist_ok=True)
    logger = logging.getLogger("feegow")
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


# Nome exato no Feegow -> subpasta em downloads/inep/
CONVENIO_PASTA: dict[str, str] = {
    "AMIL": "Amil",
    "BRADESCO OPERADORA": "Bradesco",
    "BRADESCO SAÚDE": "Bradesco",
    "HAPVIDA": "Hapvida",
    "MEDISERVICE": "Mediservice",
    "NOTRE DAME INTERMEDICA SAÚDE S.A": "Hapvida GNDI",
    "POLICLIN SAUDE": "Policlin",
    "SANTA CASA SAÚDE": "Santa Casa Saude",
    "SAO FRANCISCO VIDA": "Associacao Sao Francisco",
    "SUL AMERICA": "Sulamerica",
    "UNIMED INTERCAMBIO": "Unimed",
    "UNIMED SJCAMPOS": "Unimed",
}


REPO_ROOT = Path(__file__).resolve().parent.parent.parent


def _clinicas_root() -> Path:
    env = os.getenv("CLINICAS_ROOT", "").strip()
    if env:
        p = Path(env)
        return p if p.is_absolute() else REPO_ROOT / p
    return REPO_ROOT / "Arquivos_Dowloads_Clínicas"


def _chave(nome: str) -> str:
    sem_acento = unicodedata.normalize("NFD", nome)
    sem_acento = "".join(c for c in sem_acento if unicodedata.category(c) != "Mn")
    return re.sub(r"[^a-z0-9]", "", sem_acento.lower())


def _nome_existente(pai: Path, nome: str) -> str:
    """Reaproveita a pasta já criada pelo operador (ex.: "INEP" -> "Inep")."""
    nome = sanitize_filename(nome)
    if pai.is_dir():
        alvo = _chave(nome)
        for d in pai.iterdir():
            if d.is_dir() and _chave(d.name) == alvo:
                return d.name
    return nome


def download_folder(clinica_name: str, convenio: str, output_dir: Path) -> Path:
    """
    Padrão: Arquivos_Dowloads_Clínicas/{Clínica}/{Convênio}/[{Subclínica}/]Faturamento.
    Com DOWNLOADS_DIR (legado): output_dir/{Convênio}.
    """
    pasta = CONVENIO_PASTA.get(convenio.strip(), convenio.strip())
    if os.getenv("DOWNLOADS_DIR", "").strip():
        return output_dir / sanitize_filename(pasta)
    clinica = (os.getenv("CLINICA_PASTA") or os.getenv("CLINICA") or clinica_name).strip()
    destino = _clinicas_root()
    for parte in (clinica, pasta, os.getenv("SUBCLINICA", "").strip()):
        if parte:
            destino = destino / _nome_existente(destino, parte)
    return destino / _nome_existente(destino, "Faturamento")


def log_line(path: Path, message: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "a", encoding="utf-8") as f:
        f.write(f"{datetime.now().isoformat(timespec='seconds')} | {message}\n")
