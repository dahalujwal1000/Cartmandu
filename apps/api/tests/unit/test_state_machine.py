"""The code's allow-list must equal the approved table in docs/state-machines.md, row for row."""

import itertools
import re
from pathlib import Path

import pytest

from app.modules.escrow import machine
from app.modules.escrow.models import ActorRole, OrderStatus

DOC = Path(__file__).resolve().parents[4] / "docs" / "state-machines.md"
ROW = re.compile(r"^\| (T\d+b?) \| `(\w+)` \| `(\w+)` \| ([a-z, ]+) \|", re.MULTILINE)


def _doc_rows() -> dict[str, tuple[OrderStatus, OrderStatus, frozenset[ActorRole]]]:
    rows = {}
    for tid, source, target, actors in ROW.findall(DOC.read_text(encoding="utf-8")):
        roles = frozenset(ActorRole(a.strip()) for a in actors.split(","))
        rows[tid] = (OrderStatus(source), OrderStatus(target), roles)
    return rows


def test_allow_list_matches_the_approved_table() -> None:
    doc = _doc_rows()
    code = {t.id: (t.source, t.target, t.actors) for t in machine.TRANSITIONS}
    assert len(doc) == 26  # T1-T25 plus T10b
    assert code == doc


@pytest.mark.parametrize(
    ("source", "target"),
    [
        (s, t)
        for s, t in itertools.product(OrderStatus, OrderStatus)
        if (s, t) not in {(r.source, r.target) for r in machine.TRANSITIONS}
    ],
)
def test_every_unlisted_move_is_illegal(source: OrderStatus, target: OrderStatus) -> None:
    assert machine.find(source, target) is None


def test_terminal_states_have_no_exit() -> None:
    for state in machine.TERMINAL:
        assert machine.targets_from(state) == []


def test_every_other_state_has_an_exit() -> None:
    for state in OrderStatus:
        if state not in machine.TERMINAL:
            assert machine.targets_from(state), state


def test_transitions_that_need_a_reason() -> None:
    needs = {t.id for t in machine.TRANSITIONS if t.needs_reason}
    # Failed delivery reason codes and the decision notes the table asks for.
    assert needs == {"T12", "T14", "T22", "T23", "T24", "T25"}
