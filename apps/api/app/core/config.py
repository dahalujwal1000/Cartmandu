"""Application settings, read from environment variables (see .env.example)."""

from functools import lru_cache
from typing import Literal, Self

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

DEFAULT_JWT_SECRET = "change-me-in-real-env"  # noqa: S105 - placeholder, rejected in production


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_env: Literal["development", "test", "production"] = "development"
    database_url: str = "postgresql+psycopg://app:app@localhost:5432/commerce"
    jwt_secret: str = DEFAULT_JWT_SECRET
    cookie_secure: bool = False
    access_token_minutes: int = 30
    refresh_token_days: int = 7
    ml_service_url: str = "http://localhost:8001"
    ml_timeout_ms: int = 500
    cors_origins: str = "http://localhost:5173"
    web_base_url: str = "http://localhost:5173"  # where gateways send the buyer back
    # Escrow (docs/state-machines.md, owner decisions 2026-12-06). Demo values, not business claims.
    platform_commission_bps: int = 500
    return_window_days: int = 7
    payment_timeout_minutes: int = 30
    # COD deposit for high-risk orders (ADR 0007, owner decision 2026-12-07): the larger of the
    # delivery fee and 10% of the order, rounded up to Rs 10, at least Rs 100.
    cod_deposit_bps: int = 1_000
    cod_deposit_min_paisa: int = 10_000
    cod_deposit_step_paisa: int = 1_000
    # Payment adapters: "off" hides the method, "mock" simulates it locally (dev and tests only),
    # "sandbox" talks to the provider's test environment. Never production (AGENTS.md rule 1).
    # Delivery codes (AGENTS.md 8.4). "console" logs the code in development and test only;
    # there is no real SMS sender (never text a real phone).
    otp_sender: Literal["console"] = "console"
    otp_ttl_minutes: int = 10
    otp_max_attempts: int = 5
    otp_max_reissues: int = 3
    esewa_mode: Literal["off", "mock", "sandbox"] = "off"
    khalti_mode: Literal["off", "mock", "sandbox"] = "off"

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @model_validator(mode="after")
    def _reject_unsafe_production_config(self) -> Self:
        if self.app_env == "production":
            if self.jwt_secret == DEFAULT_JWT_SECRET or len(self.jwt_secret) < 32:
                raise ValueError(
                    "JWT_SECRET must be changed and at least 32 characters in production"
                )
            if "mock" in (self.esewa_mode, self.khalti_mode):
                raise ValueError("mock payment adapters are not allowed in production")
            if not self.cookie_secure:
                raise ValueError("COOKIE_SECURE must be true in production")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
