from fastapi.testclient import TestClient

from app import __version__
from app.main import create_app


def test_health_returns_ok() -> None:
    client = TestClient(create_app())

    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "version": __version__}


def test_models_is_empty_before_training() -> None:
    client = TestClient(create_app())

    assert client.get("/v1/models").json() == {"models": []}
