"""Validação de identidade Google OIDC e perfis locais da API."""

from __future__ import annotations

import os

from fastapi import HTTPException
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token


def verify_google_id_token(token: str) -> dict[str, str]:
    """Valida um ID token do Google e devolve a identidade estável do usuário."""
    client_id = os.getenv("GOOGLE_CLIENT_ID", "").strip()
    if not client_id:
        raise HTTPException(
            status_code=503, detail="Autenticação Google não configurada na API."
        )
    try:
        claims = google_id_token.verify_oauth2_token(
            token, google_requests.Request(), audience=client_id
        )
    except Exception as error:
        raise HTTPException(status_code=401, detail="Token inválido ou expirado.") from error
    raw_sub = claims.get("sub")
    if not isinstance(raw_sub, str) or not raw_sub.strip():
        raise HTTPException(status_code=401, detail="Token inválido ou expirado.")
    raw_name = claims.get("name")
    raw_email = claims.get("email")
    name = raw_name.strip() if isinstance(raw_name, str) and raw_name.strip() else "Estudante"
    email = raw_email.strip() if isinstance(raw_email, str) else ""
    return {
        "provider": "google",
        "subject": raw_sub.strip(),
        "name": name,
        "email": email,
    }


def resolve_local_identity(profile: str | None) -> dict[str, str]:
    """Resolve o perfil local de demonstração a partir de X-Local-Profile."""
    normalized = (profile or "").strip().lower()
    if normalized == "empty":
        return {
            "provider": "local-demo",
            "subject": "local-empty-user",
            "name": "Sofia",
            "email": "novo@plano.test",
        }
    if normalized in {"", "demo"}:
        return {
            "provider": "local-demo",
            "subject": "local-demo-user",
            "name": "Estudante local",
            "email": "local@plano.test",
        }
    raise HTTPException(
        status_code=400, detail="Perfil local inválido. Use 'demo' ou 'empty'."
    )
