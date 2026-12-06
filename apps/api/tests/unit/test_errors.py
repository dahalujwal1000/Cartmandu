from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import BaseModel

from app.core.errors import ConflictError, NotFoundError


class _Payload(BaseModel):
    quantity: int


def _app_with_failing_routes(app: FastAPI) -> FastAPI:
    @app.get("/boom/conflict")
    def conflict() -> None:
        raise ConflictError("Cannot move order from COMPLETED to SHIPPED")

    @app.get("/boom/missing")
    def missing() -> None:
        raise NotFoundError()

    @app.post("/boom/validate")
    def validate(payload: _Payload) -> _Payload:
        return payload

    return app


def test_domain_error_becomes_problem_details(app: FastAPI) -> None:
    client = TestClient(_app_with_failing_routes(app))

    response = client.get("/boom/conflict")

    assert response.status_code == 409
    assert response.headers["content-type"] == "application/problem+json"
    body = response.json()
    assert body["code"] == "conflict"
    assert body["status"] == 409
    assert body["detail"] == "Cannot move order from COMPLETED to SHIPPED"
    assert body["instance"] == "/boom/conflict"


def test_domain_error_without_detail_uses_title(app: FastAPI) -> None:
    client = TestClient(_app_with_failing_routes(app))

    body = client.get("/boom/missing").json()

    assert body["code"] == "not_found"
    assert body["detail"] == "Resource not found"


def test_validation_error_is_problem_details_with_field_errors(app: FastAPI) -> None:
    client = TestClient(_app_with_failing_routes(app))

    response = client.post("/boom/validate", json={"quantity": "many"})

    assert response.status_code == 422
    assert response.headers["content-type"] == "application/problem+json"
    body = response.json()
    assert body["code"] == "validation_error"
    assert body["errors"][0]["loc"] == ["body", "quantity"]


def test_unknown_route_is_problem_details(client: TestClient) -> None:
    response = client.get("/api/v1/does-not-exist")

    assert response.status_code == 404
    assert response.headers["content-type"] == "application/problem+json"
    assert response.json()["code"] == "not_found"
