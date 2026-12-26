"""Leitura centralizada da configuração sem expor credenciais."""

from __future__ import annotations

import os
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True)
class Settings:
    mongodb_uri: str
    database_name: str


def _load_streamlit_secrets() -> Mapping[str, Any]:
    """Carrega Secrets do Streamlit sob demanda, sem exigir Streamlit no núcleo."""
    try:
        import streamlit as st

        secrets = st.secrets
    except Exception:
        return {}
    if not hasattr(secrets, "get"):
        return {}
    return secrets


def _secret_value(secrets: Mapping[str, Any], name: str) -> str | None:
    try:
        value = secrets.get(name)
    except Exception:
        return None
    return str(value) if value else None


def get_settings() -> Settings:
    """Obtém Secrets do Streamlit e usa ambiente como fallback local."""
    secrets = _load_streamlit_secrets()
    try:
        mongodb = secrets.get("mongodb", {})
        nested_uri = mongodb.get("uri") if hasattr(mongodb, "get") else None
        nested_database = mongodb.get("database") if hasattr(mongodb, "get") else None
    except Exception:
        nested_uri = None
        nested_database = None

    uri = nested_uri or _secret_value(secrets, "MONGODB_URI") or os.getenv("MONGODB_URI")
    database_name = (
        nested_database
        or _secret_value(secrets, "MONGODB_DATABASE")
        or os.getenv("MONGODB_DATABASE")
        or "plano_estudos"
    )
    if not uri:
        raise RuntimeError("MONGODB_URI não foi configurada nos Secrets ou no ambiente.")
    return Settings(mongodb_uri=str(uri), database_name=str(database_name))
