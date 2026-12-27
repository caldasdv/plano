"""Dependências compartilhadas das rotas HTTP."""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import Depends, Header, HTTPException

from src.api.auth import resolve_local_identity, verify_google_id_token
from src.config.runtime import is_local_auth_enabled
from src.services.container import ApplicationServices, get_application_services


def get_services() -> ApplicationServices:
    return get_application_services()


def get_current_identity(
    authorization: Annotated[str | None, Header()] = None,
    x_local_profile: Annotated[str | None, Header(alias="X-Local-Profile")] = None,
) -> dict[str, str]:
    if authorization is not None:
        scheme, _, token = authorization.strip().partition(" ")
        token = token.strip()
        if scheme.lower() != "bearer" or not token:
            raise HTTPException(
                status_code=401, detail="Credenciais inválidas. Use o esquema Bearer."
            )
        return verify_google_id_token(token)
    if is_local_auth_enabled():
        return resolve_local_identity(x_local_profile)
    raise HTTPException(status_code=401, detail="Autenticação obrigatória.")


def get_current_user(
    identity: Annotated[dict[str, str], Depends(get_current_identity)],
    services: Annotated[ApplicationServices, Depends(get_services)],
) -> dict[str, Any]:
    return services.users.get_or_create_authenticated_user(identity)


CurrentUser = Annotated[dict[str, Any], Depends(get_current_user)]
CurrentServices = Annotated[ApplicationServices, Depends(get_services)]
