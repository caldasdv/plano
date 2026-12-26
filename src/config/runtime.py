"""Sinalizadores de execução seguros e explícitos."""

from __future__ import annotations

import os


def is_local_mode() -> bool:
    """Ativa o ambiente demo somente quando solicitado explicitamente."""
    return os.getenv("PLANO_LOCAL_MODE", "").strip().lower() in {"1", "true", "yes", "sim"}


def is_local_auth_enabled() -> bool:
    """Permite login local sem Google OIDC no modo demo ou com MongoDB real."""
    if is_local_mode():
        return True
    return os.getenv("PLANO_LOCAL_AUTH", "").strip().lower() in {"1", "true", "yes", "sim"}
