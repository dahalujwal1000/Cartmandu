"""Application settings, read from environment variables (see .env.example)."""

from functools import lru_cache
from typing import Literal, Self

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

DEFAULT_JWT_SECRET = "change-me-in-real-env"  # noqa: S105 - placeholder, rejected in production
ESEWA_UAT_SECRET_KEY = "8gBm/:&EnhH.1/q"  # noqa: S105 - eSewa's published UAT test key
KHALTI_PLACEHOLDER_KEYS = frozenset({"", "test_secret_key_replace_me"})


MIN_JWT_SECRET_LENGTH = 32


def insecure_jwt_secret(secret: str) -> bool:
    """The public default, or too short to resist guessing (anyone could sign sessions)."""
    return secret == DEFAULT_JWT_SECRET or len(secret) < MIN_JWT_SECRET_LENGTH


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_env: Literal["development", "test", "production"] = "development"
    database_url: str = "postgresql+psycopg://app:app@localhost:5432/commerce"
    jwt_secret: str = DEFAULT_JWT_SECRET
    cookie_secure: bool = False
    access_token_minutes: int = 30
    refresh_token_days: int = 7
    app_refresh_token_days: int = 30  # the Android app, counted from its last use (ADR 0051)
    # The oldest app (version code) that still works with this API; older ones ask for an update.
    app_oldest_version: int = 1
    # The newest one, as in apps/android/app/build.gradle.kts; older ones say that it is there.
    app_newest_version: int = 14
    ml_service_url: str = "http://localhost:8001"
    ml_timeout_ms: int = 500  # COD risk (AGENTS.md 9.5)
    ml_recommend_timeout_ms: int = 300
    ml_review_timeout_ms: int = 2000  # checked in the background, so it may take longer
    # Seconds between fake-review checks in the API (0: off; `make check-reviews` runs it once).
    review_check_seconds: int = 30
    ml_forecast_timeout_ms: int = 2000  # a batch call, so it may take longer
    # Hours between demand forecast runs in the API (0: off; `make forecast` runs it once).
    forecast_batch_hours: float = 24
    forecast_horizon_days: int = 14
    forecast_lead_time_days: int = 7  # how long a seller takes to restock (one value for all)
    # A forecast older than this is shown as the last known one, without a restock alert.
    forecast_fresh_hours: int = 36
    cors_origins: str = "http://localhost:5173"
    web_base_url: str = "http://localhost:5173"  # where gateways send the buyer back
    # Search engines: off lists only the project pages (home, /about) in the sitemap, so the
    # synthetic demo catalogue stays out of real shopping searches. On lists every product.
    seo_index_catalogue: bool = False
    # Escrow (docs/state-machines.md, owner decisions 2026-12-06). Demo values, not business claims.
    platform_commission_bps: int = 500
    return_window_days: int = 7
    # A return (ADR 0042): days for the shop to answer, then to get the item back and refund it.
    return_answer_days: int = 3
    return_collect_days: int = 7
    complaint_answer_days: int = 15  # the last day is fixed when the complaint comes in (ADR 0047)
    # Sending an order (ADR 0041): the fewest days a seller gets, the days to try again after a
    # failed delivery, and how often the job looks for reminders and orders that are too late.
    ship_min_days: int = 2
    reship_days: int = 3
    ship_deadline_minutes: float = 15
    # Hours between checks that the money of every order adds up (0: off; `make check-ledger`).
    ledger_check_hours: float = 24
    # Uploaded photos (ADR 0023): a Docker volume in the stack; the sweep deletes unused ones.
    media_root: str = "/data/media"
    media_sweep_minutes: float = 60
    # Wishlist alerts (M6): how often the job runs, and the smallest price drop worth a message.
    wishlist_alert_minutes: float = 60
    wishlist_drop_percent: float = 5
    payment_timeout_minutes: int = 30
    # COD deposit for high-risk orders (ADR 0007, owner decision 2026-12-07): the larger of the
    # delivery fee and 10% of the order, rounded up to Rs 10, at least Rs 100.
    cod_deposit_bps: int = 1_000
    cod_deposit_min_paisa: int = 10_000
    cod_deposit_step_paisa: int = 1_000
    # How much lower each parcel's delivery fee is when collected from a pickup point (N13).
    pickup_discount_paisa: int = 5_000
    # Payment adapters: "off" hides the method, "mock" simulates it locally (dev and tests only),
    # "sandbox" talks to the provider's test environment. Never production (AGENTS.md rule 1).
    # Delivery codes (AGENTS.md 8.4). "console" stands in for SMS: it logs the code, in development
    # and test only. "order_page" sends nothing: the buyer opens the code on the order page, for a
    # hosted demo (ADR 0039). There is no real SMS sender (never text a real phone).
    otp_sender: Literal["console", "order_page"] = "console"
    otp_ttl_minutes: int = 10
    otp_max_attempts: int = 5
    otp_max_reissues: int = 3
    esewa_mode: Literal["off", "mock", "sandbox"] = "off"
    khalti_mode: Literal["off", "mock", "sandbox"] = "off"
    # Nepal roadmap N5 (ADR 0033): no public sandbox for either, so mock is the only way on.
    fonepay_mode: Literal["off", "mock"] = "off"
    connectips_mode: Literal["off", "mock"] = "off"
    # eSewa's UAT merchant and the HMAC key it publishes for UAT (developer.esewa.com.np, Epay):
    # test values for everyone, not a secret. A real merchant key never goes in this project.
    esewa_merchant_code: str = "EPAYTEST"
    esewa_secret_key: str = ESEWA_UAT_SECRET_KEY
    # Khalti has no public sandbox key: each merchant signs up at develop-admin.khalti.com and uses
    # its own test key. Until one is set, Khalti in sandbox mode counts as unavailable.
    khalti_secret_key: str = ""
    gateway_timeout_seconds: float = 10.0
    # "Continue with Google" (ADR 0012): the OAuth client ID from Google Cloud Console. A client
    # ID is public by design (it is sent to every browser); no client secret is used. Empty hides
    # the button.
    google_client_id: str = ""
    # The same button in the Android app (ADR 0051). It needs an entry of its own in Google Cloud
    # Console, with the app's id and fingerprint (docs/android.md); until then the app hides it.
    google_android: bool = False
    # Order messages on phones with the app (ADR 0051): the whole JSON key file of a Firebase
    # service account. Secret. Empty: no messages to phones.
    firebase_service_account: str = ""
    # Where the web app lives; password reset links point here.
    web_url: str = "http://localhost:5173"
    # How often the API checks unpaid payments past the timeout (T6) and retries refunds.
    # 0 turns the background sweep off (`make expire-payments` still runs it once).
    payment_sweep_seconds: int = 60
    # Background jobs (M13, ADR 0031): the API runs them in threads unless this is false; then
    # the worker container (`python -m app.jobs.worker`) runs them instead.
    run_jobs: bool = True
    # With RUN_JOBS=false and no worker container, a visit runs the jobs that are due. For a server
    # that sleeps while nobody is there (app/jobs/visits.py, docs/railway.md).
    jobs_on_visit: bool = False
    # "json" writes one JSON object per log line (production); "text" is easier to read locally.
    log_format: Literal["text", "json"] = "text"
    # Email (M13): "log" only logs that a message would go out; "smtp" sends it to SMTP_HOST,
    # which in development is Mailpit (http://localhost:8025), so nothing reaches a real inbox;
    # "resend" sends reset links, and only those, to real mailboxes (ADR 0055).
    email_sender: Literal["log", "smtp", "resend"] = "log"
    smtp_host: str = "localhost"
    smtp_port: int = 1025
    smtp_from: str = "Cartmandu <no-reply@cartmandu.test>"
    resend_api_key: str = ""  # secret
    email_from: str = ""  # for resend: a sender on a domain that is verified there

    @property
    def khalti_key_configured(self) -> bool:
        return self.khalti_secret_key.strip() not in KHALTI_PLACEHOLDER_KEYS

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @model_validator(mode="after")
    def _reject_unsafe_production_config(self) -> Self:
        if self.app_env == "production":
            if insecure_jwt_secret(self.jwt_secret):
                raise ValueError(
                    "JWT_SECRET must be changed and at least 32 characters in production"
                )
            modes = (self.esewa_mode, self.khalti_mode, self.fonepay_mode, self.connectips_mode)
            if "mock" in modes:
                raise ValueError("mock payment adapters are not allowed in production")
            if not self.cookie_secure:
                raise ValueError("COOKIE_SECURE must be true in production")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
