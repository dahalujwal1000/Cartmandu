"""Password strength rules (ADR 0021, NIST SP 800-63B 5.1.1.2)."""

import pytest

from app.modules.auth.passwords import weakness


@pytest.mark.parametrize(
    ("password", "reason"),
    [
        ("aaaaaaaa", "repetitive"),
        ("abababab", "repetitive"),
        ("12345678", "sequential"),
        ("87654321", "sequential"),
        ("abcdefgh", "sequential"),
        ("asdfghjk", "sequential"),
        ("password", "common"),
        ("Password123!", "common"),
        ("namaste2026", "common"),
        ("cartmandu!!", "common"),
        ("11112222", "repetitive"),
        ("19901990", "common"),
        ("sita.sharma77", "personal"),
        ("bestsharma", "personal"),
    ],
)
def test_easy_passwords_are_named(password: str, reason: str) -> None:
    assert weakness(password, email="sita.sharma@example.com", name="Sita Sharma") == reason


@pytest.mark.parametrize(
    "password", ["correct-horse-battery", "Himal@Jhapa77", "teal-river-quiet-9", "nep4l-trek-9!"]
)
def test_ordinary_passphrases_pass(password: str) -> None:
    assert weakness(password, email="sita.sharma@example.com", name="Sita Sharma") is None


def test_short_names_are_not_treated_as_personal() -> None:
    assert weakness("ram-the-gardener-7", email="ram@example.com", name="Ram") is None
