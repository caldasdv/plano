"""Conexão compartilhada com o MongoDB Atlas ou com o MongoDB em memória local."""

from __future__ import annotations

from threading import Lock

from pymongo import MongoClient
from pymongo.server_api import ServerApi

from src.config.runtime import is_local_mode
from src.config.settings import get_settings
from src.database.indexes import ensure_indexes
from src.database.local_seed import seed_local_database

_database_cache = None
_client_cache = None
_cache_lock = Lock()


def get_database():
    """Retorna a conexão em cache, criando-a sob demanda uma única vez."""
    global _database_cache, _client_cache
    if _database_cache is not None:
        return _database_cache
    with _cache_lock:
        if _database_cache is not None:
            return _database_cache
        if is_local_mode():
            import mongomock

            database = mongomock.MongoClient()["plano_estudos_local"]
            ensure_indexes(database)
            seed_local_database(database)
            _database_cache = database
            return database
        settings = get_settings()
        client = MongoClient(
            settings.mongodb_uri,
            server_api=ServerApi("1"),
            serverSelectionTimeoutMS=5000,
        )
        try:
            client.admin.command("ping")
            database = client[settings.database_name]
            ensure_indexes(database)
        except Exception:
            try:
                client.close()
            except Exception:
                pass
            raise
        _client_cache = client
        _database_cache = database
        return database


def _clear_database_cache() -> None:
    """Descarta o cache e fecha o cliente MongoClient real, quando existir."""
    global _database_cache, _client_cache
    with _cache_lock:
        if _client_cache is not None:
            try:
                _client_cache.close()
            except Exception:
                pass
        _client_cache = None
        _database_cache = None


get_database.clear = _clear_database_cache
