"""ML inference service. Called only by the API, never by the browser."""

from fastapi import FastAPI

from app import __version__
from app.registry import loaded_models
from app.schemas import HealthResponse, ModelsResponse


def create_app() -> FastAPI:
    app = FastAPI(title="Trusted Commerce Nepal ML", version=__version__)

    @app.get("/health")
    def health() -> HealthResponse:
        return HealthResponse(status="ok", version=__version__)

    @app.get("/v1/models")
    def models() -> ModelsResponse:
        return ModelsResponse(models=loaded_models())

    return app


app = create_app()
