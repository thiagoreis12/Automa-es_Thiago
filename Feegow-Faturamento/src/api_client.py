"""Cliente opcional da API REST Feegow (x-access-token).

A API NÃO possui endpoint para download de XML de lotes TISS.
Usamos apenas para listar convênios cadastrados e validar nomes.
"""

from __future__ import annotations

import logging
from typing import Any

import urllib.request
import json

from .config import Settings

logger = logging.getLogger(__name__)


class FeegowApiClient:
    def __init__(self, settings: Settings):
        self.settings = settings
        self.token = settings.api_token

    @property
    def enabled(self) -> bool:
        return bool(self.token)

    def list_insurances(self, unidade_id: int = 0) -> list[dict[str, Any]]:
        if not self.enabled:
            return []

        url = f"{self.settings.api_base}/insurance/list?unidade_id={unidade_id}"
        req = urllib.request.Request(
            url,
            headers={"x-access-token": self.token, "Content-Type": "application/json"},
            method="GET",
        )
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                data = json.loads(resp.read().decode("utf-8"))
        except Exception as exc:
            logger.warning("API Feegow indisponível: %s", exc)
            return []

        content = data.get("content") or data.get("data") or []
        if isinstance(content, dict):
            content = content.get("insurances") or content.get("convenios") or []
        return content if isinstance(content, list) else []

    def validate_convenio_names(self, names: list[str]) -> None:
        if not self.enabled or not names:
            return

        insurances = self.list_insurances()
        if not insurances:
            logger.info("Token API configurado, mas lista de convênios vazia ou falhou.")
            return

        api_names = set()
        for item in insurances:
            for key in ("nome", "name", "Nome", "convenio", "Convenio"):
                val = item.get(key)
                if val:
                    api_names.add(str(val).strip())

        for name in names:
            if name not in api_names:
                logger.warning(
                    "Convênio '%s' não encontrado na API — confira o texto exato na tela Administrar Lotes.",
                    name,
                )
