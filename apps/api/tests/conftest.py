import os
from collections.abc import Iterator

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

# Tests never read the developer's .env or touch the shared development database.
# `make test-db` starts a throwaway PostgreSQL on port 5433; CI overrides DATABASE_URL.
os.environ["APP_ENV"] = "test"
# No ML service in tests: COD risk falls back to medium unless a test fakes the scorer.
os.environ["ML_SERVICE_URL"] = ""
os.environ.setdefault("DATABASE_URL", "postgresql+psycopg://app:app@localhost:5433/commerce_test")
os.environ.setdefault("JWT_SECRET", "test-secret-not-used-anywhere-else-0123456789")


@pytest.fixture(autouse=True)
def _reset_rate_limits() -> Iterator[None]:
    from app.core.rate_limit import reset_all_limiters

    reset_all_limiters()
    yield
    reset_all_limiters()


@pytest.fixture(autouse=True)
def _reset_search_synonyms() -> Iterator[None]:
    """Admin synonyms are cached per process (N3); each test's database is rolled back."""
    from app.modules.search.service import clear_synonym_cache

    clear_synonym_cache()
    yield
    clear_synonym_cache()


@pytest.fixture
def app() -> FastAPI:
    from app.main import create_app

    return create_app()


@pytest.fixture
def client(app: FastAPI) -> Iterator[TestClient]:
    with TestClient(app) as test_client:
        yield test_client
