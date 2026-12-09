"""ML inference service. Called only by the API, never by the browser."""

from fastapi import FastAPI, HTTPException

from app import __version__
from app.cod_risk import CodRiskFeatures, contributions, level_for, to_row, top_reasons
from app.recommender import Hybrid, history_weights
from app.registry import Registry, from_environment
from app.review_fraud import FLAGS, ReviewFacts, ReviewFraudModel
from app.schemas import (
    CodRiskResponse,
    HealthResponse,
    ModelsResponse,
    Reason,
    RecommendedItem,
    RecommendRequest,
    RecommendResponse,
    ReviewFlag,
    ReviewFraudResponse,
)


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

    @app.post("/v1/recommend")
    def recommend(request: RecommendRequest) -> RecommendResponse:
        loaded = models.get("recommender")
        if loaded is None:
            # The API falls back to its popularity list, as on a timeout (AGENTS.md 9.5).
            raise HTTPException(503, "model_not_loaded")
        hybrid: Hybrid = loaded.model
        # Products the model has never seen (added after training) are skipped, not an error.
        known = [(hybrid.index[t.slug], t.kind) for t in request.touches if t.slug in hybrid.index]
        exclude = [hybrid.index[s] for s in request.exclude if s in hybrid.index]
        picks = hybrid.recommend(history_weights(known), request.k, exclude)
        return RecommendResponse(
            items=[
                RecommendedItem(
                    slug=hybrid.slugs[p.item],
                    score=round(p.score, 4),
                    reason=p.reason,
                    because=hybrid.slugs[p.because],
                )
                for p in picks
            ],
            model_version=loaded.version,
        )

    @app.post("/v1/review-fraud")
    def review_fraud(facts: ReviewFacts) -> ReviewFraudResponse:
        loaded = models.get("review_fraud")
        if loaded is None:
            # The API leaves the review published and checks it again later (AGENTS.md 9.5).
            raise HTTPException(503, "model_not_loaded")
        detector: ReviewFraudModel = loaded.model
        scored = detector.explain(facts)
        return ReviewFraudResponse(
            score=round(scored.score, 4),
            flagged=scored.flagged,
            flags=[ReviewFlag(code=c, text=FLAGS[c]) for c in scored.flags],
            model_version=loaded.version,
        )

    return app


app = create_app()
