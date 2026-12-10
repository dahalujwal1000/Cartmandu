"""TOTP against the RFC 6238 appendix B test vectors, and the app-facing checks."""

import pytest

from app.modules.auth import totp

# RFC 6238 appendix B: 8 digits; the seed is ASCII, repeated to each digest's key length.
SEEDS = {
    "sha1": b"12345678901234567890",
    "sha256": b"12345678901234567890123456789012",
    "sha512": b"1234567890123456789012345678901234567890123456789012345678901234",
}
VECTORS = [
    (59, "94287082", "46119246", "90693936"),
    (1111111109, "07081804", "68084774", "25091201"),
    (1111111111, "14050471", "67062674", "99943326"),
    (1234567890, "89005924", "91819424", "93441116"),
    (2000000000, "69279037", "90698825", "38618901"),
    (20000000000, "65353130", "77737706", "47863826"),
]


@pytest.mark.parametrize(("t", "sha1", "sha256", "sha512"), VECTORS)
def test_rfc_6238_vectors(t: int, sha1: str, sha256: str, sha512: str) -> None:
    for digest, expected in (("sha1", sha1), ("sha256", sha256), ("sha512", sha512)):
        assert totp.totp(SEEDS[digest], t, digits=8, digest=digest) == expected


def test_rfc_4226_hotp_vectors() -> None:
    expected = ["755224", "287082", "359152", "969429", "338314", "254676", "287922", "162583"]
    assert [totp.hotp(SEEDS["sha1"], c) for c in range(8)] == expected


def test_verify_accepts_one_step_of_drift_and_refuses_replay() -> None:
    secret = totp.new_secret()
    key = totp._key(secret)
    t = 1_800_000_000.0
    now = totp.totp(key, t)
    step = totp.verify(secret, now, t, last_step=None)
    assert step == int(t // 30)
    assert totp.verify(secret, now, t, last_step=step) is None  # used once already
    assert totp.verify(secret, totp.totp(key, t - 30), t, last_step=None) is not None
    assert totp.verify(secret, totp.totp(key, t - 90), t, last_step=None) is None
    assert totp.verify(secret, "12345", t, last_step=None) is None
    assert totp.verify(secret, "abcdef", t, last_step=None) is None


def test_otpauth_link() -> None:
    uri = totp.otpauth_uri("JBSWY3DPEHPK3PXP", "admin@example.com")
    assert uri.startswith("otpauth://totp/Cartmandu%3Aadmin%40example.com?secret=JBSWY3DPEHPK3PXP")
    assert "issuer=Cartmandu" in uri and "period=30" in uri
