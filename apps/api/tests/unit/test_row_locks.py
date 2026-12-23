"""A row lock has to read the row again.

A request that waits for a lock may have loaded the row before. SQLAlchemy then keeps the values it
already has, so the decision is made on what was true before the wait. `app.core.db.for_update` and
`populate_existing` prevent that; this test finds a lock that forgets it.
"""

import ast
from pathlib import Path

APP = Path(__file__).resolve().parents[2] / "app"
HELPER = APP / "core" / "db.py"


def _forgetful_locks() -> list[str]:
    found = []
    for path in APP.rglob("*.py"):
        if path == HELPER:
            continue
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
            if not isinstance(node, ast.Call):
                continue
            by_hand = isinstance(node.func, ast.Attribute) and node.func.attr == "with_for_update"
            options = {k.arg for k in node.keywords}
            kept = "with_for_update" in options and "populate_existing" not in options
            if by_hand or kept:
                found.append(f"{path.relative_to(APP)}:{node.lineno}")
    return sorted(found)


def test_every_lock_reads_its_row_again() -> None:
    assert _forgetful_locks() == []
