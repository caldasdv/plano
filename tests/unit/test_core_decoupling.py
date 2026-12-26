import subprocess
import sys
import threading
import time
from types import SimpleNamespace

import pytest
import streamlit as st
from streamlit.testing.v1 import AppTest

from src.config import runtime, settings
from src.config.settings import Settings
from src.database import connection
from src.database.local_seed import seed_local_database
from src.ui import auth


def test_core_imports_do_not_load_streamlit():
    code = (
        "import importlib, pkgutil, sys\n"
        "packages = [\n"
        "    'src.config', 'src.database', 'src.domain',\n"
        "    'src.repositories', 'src.services',\n"
        "]\n"
        "for package_name in packages:\n"
        "    package = importlib.import_module(package_name)\n"
        "    for info in pkgutil.walk_packages(package.__path__, package_name + '.'):\n"
        "        importlib.import_module(info.name)\n"
        "loaded = sorted(\n"
        "    name for name in sys.modules\n"
        "    if name == 'streamlit' or name.startswith('streamlit.')\n"
        ")\n"
        "assert not loaded, loaded\n"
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


def test_get_settings_precedence_nested_secrets_flat_secrets_and_environment(monkeypatch):
    monkeypatch.setenv("MONGODB_URI", "mongodb://env-host")
    monkeypatch.setenv("MONGODB_DATABASE", "env_db")

    monkeypatch.setattr(
        settings,
        "_load_streamlit_secrets",
        lambda: {"MONGODB_URI": "mongodb://flat-host", "MONGODB_DATABASE": "flat_db"},
    )
    loaded = settings.get_settings()
    assert loaded == Settings(mongodb_uri="mongodb://flat-host", database_name="flat_db")

    monkeypatch.setattr(
        settings,
        "_load_streamlit_secrets",
        lambda: {
            "MONGODB_URI": "mongodb://flat-host",
            "MONGODB_DATABASE": "flat_db",
            "mongodb": {
                "uri": "mongodb://nested-host",
                "database": "nested_db",
            },
        },
    )
    loaded = settings.get_settings()
    assert loaded == Settings(mongodb_uri="mongodb://nested-host", database_name="nested_db")


class FakeCollection:
    def list_indexes(self):
        return []

    def create_index(self, *args, **kwargs):
        return "created"

    def drop_index(self, name):
        return None


class FakeAdmin:
    def __init__(self, *, fail_ping: bool = False) -> None:
        self.fail_ping = fail_ping
        self.pings = 0

    def command(self, name):
        assert name == "ping"
        self.pings += 1
        if self.fail_ping:
            raise RuntimeError("ping failed")
        return {"ok": 1}


class FakeDatabase(SimpleNamespace):
    def __init__(self) -> None:
        super().__init__(
            users=FakeCollection(),
            subjects=FakeCollection(),
            academic_periods=FakeCollection(),
            class_meetings=FakeCollection(),
            study_sessions=FakeCollection(),
            topics=FakeCollection(),
            evaluations=FakeCollection(),
        )


class FakeMongoClient:
    instances: list["FakeMongoClient"] = []
    fail_ping = False
    delay = 0.0

    def __init__(self, uri, **kwargs) -> None:
        self.uri = uri
        self.kwargs = kwargs
        self.admin = FakeAdmin(fail_ping=self.fail_ping)
        self.database = FakeDatabase()
        self.closed = False
        self.database_name = None
        if self.delay:
            time.sleep(self.delay)
        FakeMongoClient.instances.append(self)

    def __getitem__(self, name):
        self.database_name = name
        return self.database

    def close(self):
        self.closed = True


def setup_real_connection(monkeypatch, *, fail_ping: bool = False, delay: float = 0.0):
    monkeypatch.delenv("PLANO_LOCAL_MODE", raising=False)
    monkeypatch.delenv("PLANO_LOCAL_AUTH", raising=False)
    monkeypatch.setattr(
        connection,
        "get_settings",
        lambda: Settings(mongodb_uri="mongodb://fake-host:27017", database_name="plano_test"),
    )
    FakeMongoClient.instances = []
    FakeMongoClient.fail_ping = fail_ping
    FakeMongoClient.delay = delay
    monkeypatch.setattr(connection, "MongoClient", FakeMongoClient)
    connection.get_database.clear()
    return FakeMongoClient


def test_get_database_real_path_caches_and_clear_closes_client(monkeypatch):
    fake_client = setup_real_connection(monkeypatch)
    try:
        first = connection.get_database()
        second = connection.get_database()

        assert first is second
        assert len(fake_client.instances) == 1
        client = fake_client.instances[0]
        assert client.uri == "mongodb://fake-host:27017"
        assert client.kwargs["serverSelectionTimeoutMS"] == 5000
        assert client.database_name == "plano_test"
        assert client.admin.pings == 1
        assert client.closed is False

        connection.get_database.clear()

        assert client.closed is True
        assert connection._client_cache is None
        assert connection._database_cache is None

        fresh = connection.get_database()
        assert len(fake_client.instances) == 2
        assert fresh is not first
    finally:
        connection.get_database.clear()


@pytest.mark.parametrize("failure", ["ping", "ensure_indexes"])
def test_get_database_real_path_closes_client_and_keeps_cache_empty_on_failure(
    monkeypatch, failure
):
    fake_client = setup_real_connection(monkeypatch, fail_ping=failure == "ping")
    if failure == "ensure_indexes":
        def failing_ensure_indexes(database):
            raise RuntimeError("index failure")

        monkeypatch.setattr(connection, "ensure_indexes", failing_ensure_indexes)
    try:
        with pytest.raises(RuntimeError):
            connection.get_database()

        assert len(fake_client.instances) == 1
        assert fake_client.instances[0].closed is True
        assert connection._client_cache is None
        assert connection._database_cache is None
    finally:
        connection.get_database.clear()


def test_get_database_real_path_builds_client_only_once_across_threads(monkeypatch):
    fake_client = setup_real_connection(monkeypatch, delay=0.05)
    barrier = threading.Barrier(2)
    results = []
    errors = []

    def worker():
        try:
            barrier.wait()
            results.append(connection.get_database())
        except Exception as error:  # pragma: no cover - surfaced by assertion below
            errors.append(error)

    threads = [threading.Thread(target=worker) for _ in range(2)]
    try:
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()

        assert not errors
        assert len(results) == 2
        assert results[0] is results[1]
        assert len(fake_client.instances) == 1
    finally:
        connection.get_database.clear()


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


@pytest.mark.parametrize(
    ("local_mode", "local_auth", "expected"),
    [
        (None, None, False),
        (None, "false", False),
        ("false", "false", False),
        ("false", "true", True),
        ("false", " YES ", True),
        ("false", "1", True),
        ("false", "sim", True),
        ("true", None, True),
        ("true", "false", True),
    ],
)
def test_is_local_auth_enabled(monkeypatch, local_mode, local_auth, expected):
    if local_mode is None:
        monkeypatch.delenv("PLANO_LOCAL_MODE", raising=False)
    else:
        monkeypatch.setenv("PLANO_LOCAL_MODE", local_mode)
    if local_auth is None:
        monkeypatch.delenv("PLANO_LOCAL_AUTH", raising=False)
    else:
        monkeypatch.setenv("PLANO_LOCAL_AUTH", local_auth)

    assert runtime.is_local_auth_enabled() is expected


def test_local_auth_with_real_mongodb_skips_google_and_shows_mongodb_sidebar(monkeypatch):
    monkeypatch.setenv("PLANO_LOCAL_MODE", "false")
    monkeypatch.setenv("PLANO_LOCAL_AUTH", "true")

    class ExplodingUser:
        def get(self, *args, **kwargs):
            raise AssertionError("Login local não deve consultar st.user.")

    def external_access(*args, **kwargs):
        raise AssertionError("Login local não deve exigir OIDC nem banco no teste.")

    monkeypatch.setattr(st, "user", ExplodingUser())
    monkeypatch.setattr(auth, "_auth_is_configured", external_access)

    app = AppTest.from_string(
        """
from types import SimpleNamespace
import streamlit as st
from src.ui.auth import get_current_identity, require_login
from src.ui.sidebar import render_account_sidebar

require_login()
identity = get_current_identity()
st.session_state["observed_identity"] = identity
render_account_sidebar(
    SimpleNamespace(), {"name": identity["name"], "email": identity["email"]}
)
"""
    ).run()

    assert not app.exception
    assert app.button(key="local_demo_login").label == "Entrar na conta local"
    assert not any(button.key == "local_empty_login" for button in app.button)
    visible_text = [item.value for item in app.caption] + [item.value for item in app.markdown]
    assert not any("dados de exemplo" in text for text in visible_text)
    assert any(
        caption.value == "Ambiente local conectado ao MongoDB sem Google OIDC."
        for caption in app.caption
    )
    assert not app.warning
    assert not any(button.key == "account_logout" for button in app.button)

    app.button(key="local_demo_login").click().run()

    assert not app.exception
    assert app.session_state["plan_local_authenticated"]
    assert app.session_state["observed_identity"] == {
        "provider": "local-demo",
        "subject": "local-demo-user",
        "name": "Estudante local",
        "email": "local@plano.test",
    }
    logout = app.button(key="local_demo_logout")
    assert logout.label == "Sair"
    assert any(
        caption.value == "Ambiente local · MongoDB" for caption in app.sidebar.caption
    )

    logout.click().run()

    assert not app.exception
    assert "plan_local_authenticated" not in app.session_state
    assert app.button(key="local_demo_login")


def test_real_mongodb_local_auth_uses_real_path_without_local_seed(monkeypatch):
    fake_client = setup_real_connection(monkeypatch)
    monkeypatch.setenv("PLANO_LOCAL_MODE", "false")
    monkeypatch.setenv("PLANO_LOCAL_AUTH", "true")

    def forbidden_seed(*args, **kwargs):
        raise AssertionError("O login local no MongoDB real não deve chamar seed_local_database.")

    monkeypatch.setattr(connection, "seed_local_database", forbidden_seed)
    try:
        database = connection.get_database()

        assert len(fake_client.instances) == 1
        client = fake_client.instances[0]
        assert client.uri == "mongodb://fake-host:27017"
        assert client.database_name == "plano_test"
        assert database is client.database
    finally:
        connection.get_database.clear()
