import uuid
from datetime import UTC, datetime, timedelta

import jwt
import pytest

from app.core.security import (
    InvalidTokenError,
    create_token,
    decode_token,
    hash_password,
    tokens_match,
    verify_password,
)

SECRET = "unit-test-secret-0123456789abcdef"


def test_password_hash_is_argon2id_and_verifies() -> None:
    hashed = hash_password("s3cret-pass")

    assert hashed.startswith("$argon2id$")
    assert verify_password("s3cret-pass", hashed)


def test_wrong_password_does_not_verify() -> None:
    assert not verify_password("wrong", hash_password("s3cret-pass"))


def test_missing_hash_never_verifies() -> None:
    assert not verify_password("anything", None)


def test_corrupt_hash_does_not_raise() -> None:
    assert not verify_password("anything", "not-a-hash")


def _token(**overrides: object) -> str:
    args: dict[str, object] = {
        "user_id": uuid.uuid4(),
        "role": "buyer",
        "token_version": 0,
        "token_type": "access",
        "session_id": uuid.uuid4(),
        "secret": SECRET,
        "lifetime": timedelta(minutes=5),
    }
    args.update(overrides)
    return create_token(**args)  # type: ignore[arg-type]


def test_token_round_trip() -> None:
    user_id = uuid.uuid4()

    claims = decode_token(
        _token(user_id=user_id, role="seller", token_version=3),
        secret=SECRET,
        expected_type="access",
    )

    assert (claims.user_id, claims.role, claims.token_version) == (user_id, "seller", 3)


def test_expired_token_is_rejected() -> None:
    old = datetime.now(UTC) - timedelta(hours=1)

    with pytest.raises(InvalidTokenError):
        decode_token(_token(now=old), secret=SECRET, expected_type="access")


def test_refresh_token_cannot_be_used_as_access_token() -> None:
    with pytest.raises(InvalidTokenError, match="access"):
        decode_token(_token(token_type="refresh"), secret=SECRET, expected_type="access")


def test_token_signed_with_other_secret_is_rejected() -> None:
    with pytest.raises(InvalidTokenError):
        decode_token(
            _token(secret="another-secret-0123456789abcdef-xyz"),
            secret=SECRET,
            expected_type="access",
        )


def test_unsigned_token_is_rejected() -> None:
    forged = jwt.encode(
        {
            "sub": str(uuid.uuid4()),
            "role": "admin",
            "ver": 0,
            "typ": "access",
            "iat": 0,
            "exp": 2**40,
        },
        key="",
        algorithm="none",
    )

    with pytest.raises(InvalidTokenError):
        decode_token(forged, secret=SECRET, expected_type="access")


@pytest.mark.parametrize(
    ("a", "b", "expected"),
    [("abc", "abc", True), ("abc", "abd", False), (None, "abc", False), ("", "", False)],
)
def test_tokens_match(a: str | None, b: str | None, expected: bool) -> None:
    assert tokens_match(a, b) is expected


def test_tokens_carry_their_session_and_old_ones_without_it_are_refused() -> None:
    sid = uuid.uuid4()
    assert (
        decode_token(_token(session_id=sid), secret=SECRET, expected_type="access").session_id
        == sid
    )
    now = datetime.now(UTC)
    legacy = jwt.encode(
        {
            "sub": str(uuid.uuid4()),
            "role": "buyer",
            "ver": 0,
            "typ": "access",
            "iat": now,
            "exp": now + timedelta(minutes=5),
        },
        SECRET,
        algorithm="HS256",
    )
    with pytest.raises(InvalidTokenError):
        decode_token(legacy, secret=SECRET, expected_type="access")
