"""The website and the app check an order number before they ask (tests/shared/shopRules.json).
What they let through has to be what the server can read, and the other way round."""

import json
from pathlib import Path

import pytest

from app.modules.escrow.lookups import parse_number

SHARED = Path(__file__).parents[4] / "tests/shared/shopRules.json"
EXAMPLES = json.loads(SHARED.read_text(encoding="utf-8"))["orderNumbers"]


@pytest.mark.parametrize("example", EXAMPLES, ids=lambda e: e["text"] or "empty")
def test_reads_what_the_pages_call_a_whole_number(example: dict[str, str]) -> None:
    assert (parse_number(example["text"]) is not None) == (example["is"] == "whole")
