"""ML inference service. Called only by the API, never by the browser."""

from fastapi import FastAPI, HTTPException

from app import __version__
from app.cod_risk import CodRiskFeatures, contributions, level_for, to_row, top_reasons
from app.registry import Registry, from_environment
from app.schemas import CodRiskResponse, HealthResponse, ModelsResponse, Reason


def create_app(registry: Registry | None = None) -> FastAPI:
    models = registry if registry is not None else from_environment()
    app = FastAPI(title="Cartmandu ML", version=__version__)

    @app.get("/health")
    def health() -> HealthResponse:
        return HealthResponse(status="ok", version=__version__)

    @app.get("/v1/models")
    def list_models() -> ModelsResponse:
        return ModelsResponse(models=models.info())

    @app.post("/v1/cod-risk")
    def cod_risk(features: CodRiskFeatures) -> CodRiskResponse:
        loaded = models.get("cod_risk")
        if loaded is None:
            # The API treats this like a timeout: medium risk, logged (AGENTS.md 9.5).
            raise HTTPException(503, "model_not_loaded")

        def predict(rows: list[list[float]]) -> list[float]:
            return [float(p) for p in loaded.model.predict_proba(rows)[:, 1]]

        score = predict([to_row(features)])[0]
        th = loaded.meta["thresholds"]
        reasons = top_reasons(contributions(predict, features, loaded.meta["reference"]))
        return CodRiskResponse(
            level=level_for(score, th["medium"], th["high"]),
            score=round(score, 4),
            reasons=[Reason(code=c, text=t) for c, t in reasons],
            model_version=loaded.version,
        )

    return app


app = create_app()
