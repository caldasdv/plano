import subprocess
import sys

import pytest

from src.config import settings
from src.database import connection
from src.database.local_seed import seed_local_database


def test_core_imports_do_not_load_streamlit():
    code = (
        "import sys, src.config.settings, src.database.connection, "
        "src.database.local_seed, src.services.container; "
        "assert 'streamlit' not in sys.modules"
    )
    result = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True)
    assert result.returncode == 0, result.stderr


def test_get_settings_reads_environment_and_default_database(monkeypatch):
    monkeypatch.setattr(settings, "_load_streamlit_secrets", lambda: {})
    monkeypatch.setenv("MONGODB_URI", "mongodb://localhost:27017")
    monkeypatch.delenv("MONGODB_DATABASE", raising=False)

    loaded = settings.get_settings()

    assert loaded.mongodb_uri == "mongodb://localhost:27017"
    assert loaded.database_name == "plano_estudos"

    monkeypatch.setenv("MONGODB_DATABASE", "banco_teste")
    assert settings.get_settings().database_name == "banco_teste"


def test_get_settings_requires_mongodb_uri(monkeypatch):
    monkeypatch.setattr(settings, "_load_streamlit_secrets", lambda: {})
    monkeypatch.delenv("MONGODB_URI", raising=False)

    with pytest.raises(
        RuntimeError, match="MONGODB_URI não foi configurada nos Secrets ou no ambiente."
    ):
        settings.get_settings()


def test_get_database_local_mode_seeds_caches_and_clears(monkeypatch):
    monkeypatch.setenv("PLANO_LOCAL_MODE", "true")
    connection.get_database.clear()
    try:
        first = connection.get_database()
        assert first.users.count_documents({}) == 1
        assert first.subjects.count_documents({}) == 6
        assert first.academic_periods.count_documents({}) == 1
        assert first.topics.count_documents({}) > 0

        second = connection.get_database()
        assert second is first

        connection.get_database.clear()
        fresh = connection.get_database()
        assert fresh is not first
        assert fresh.users.count_documents({}) == 1

        connection.get_database.clear()
    finally:
        connection.get_database.clear()


def test_seed_local_database_is_idempotent(monkeypatch):
    monkeypatch.setenv("PLANO_LOCAL_MODE", "true")
    connection.get_database.clear()
    try:
        database = connection.get_database()
        before = database.subjects.count_documents({})
        seed_local_database(database)
        assert database.subjects.count_documents({}) == before
        connection.get_database.clear()
    finally:
        connection.get_database.clear()
