"""AGENTS.md 4: a module may call another module's service, never its repository or models.

This is what keeps "only escrow changes order state" true: no other module can even import
the order tables to write them.
"""

import ast
from pathlib import Path

MODULES = Path(__file__).resolve().parents[2] / "app" / "modules"
PRIVATE = ("repository", "models")


def _violations() -> list[str]:
    found = []
    for path in MODULES.rglob("*.py"):
        owner = path.relative_to(MODULES).parts[0]
        tree = ast.parse(path.read_text(encoding="utf-8"))
        for node in ast.walk(tree):
            names: list[str] = []
            if isinstance(node, ast.ImportFrom) and node.module:
                names = [node.module] + [f"{node.module}.{a.name}" for a in node.names]
            elif isinstance(node, ast.Import):
                names = [a.name for a in node.names]
            for name in names:
                parts = name.split(".")
                if parts[:2] != ["app", "modules"] or len(parts) < 4:
                    continue
                other, layer = parts[2], parts[3]
                if other != owner and layer in PRIVATE:
                    found.append(f"{path.relative_to(MODULES)} imports {name}")
    return sorted(set(found))


def test_modules_only_use_each_others_services() -> None:
    assert _violations() == []
