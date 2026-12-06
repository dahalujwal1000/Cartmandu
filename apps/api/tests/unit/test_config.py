import pytest
from pydantic import ValidationError

from app.core.config import DEFAULT_JWT_SECRET, Settings


def test_cors_origins_are_split_on_commas() -> None:
    settings = Settings(cors_origins="http://a.test, http://b.test,")

    assert settings.cors_origin_list == ["http://a.test", "http://b.test"]


def test_production_rejects_default_jwt_secret() -> None:
    with pytest.raises(ValidationError, match="JWT_SECRET"):
        Settings(app_env="production", jwt_secret=DEFAULT_JWT_SECRET, cookie_secure=True)


def test_production_rejects_short_jwt_secret() -> None:
    with pytest.raises(ValidationError, match="JWT_SECRET"):
        Settings(app_env="production", jwt_secret="too-short", cookie_secure=True)


def test_production_requires_secure_cookies() -> None:
    with pytest.raises(ValidationError, match="COOKIE_SECURE"):
        Settings(app_env="production", jwt_secret="x" * 32, cookie_secure=False)


def test_production_accepts_safe_config() -> None:
    settings = Settings(app_env="production", jwt_secret="x" * 32, cookie_secure=True)

    assert settings.app_env == "production"
