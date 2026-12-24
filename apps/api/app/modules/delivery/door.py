"""Opening the parcel with the rider before the code is given (ADR 0044).

The buyer looks at what is in the parcel and only then hands over the code. If something is wrong
they say so on their order page: the code stops working at once, the rider reads why and takes the
parcel back. The order itself moves only when the rider confirms that (T14, `service.failed`).
"""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app.core.errors import ConflictError
from app.modules.delivery import repository
from app.modules.delivery.models import DeliveryTask, DoorProblem, TaskStatus


class NotAtTheDoorError(ConflictError):
    code = "not_at_the_door"
    title = "This is only possible while the rider is with you."


class DoorProblemError(ConflictError):
    code = "door_problem"
    title = "The buyer found something wrong with this parcel, so the code does not work."


@dataclass(frozen=True)
class Finding:
    problem: DoorProblem
    note: str | None
    at: datetime
    given_back: bool  # the rider has the parcel again


def check_nothing_wrong(task: DeliveryTask) -> None:
    """No code is shown, checked or sent again while the buyer says that something is wrong."""
    if task.problem is not None:
        raise DoorProblemError()


def report(session: Session, order_id: uuid.UUID, problem: DoorProblem, note: str | None) -> None:
    """Said again, it replaces what was said before. The caller has checked whose order it is."""
    _record(_at_the_door(session, order_id), problem, note)
    session.commit()


def withdraw(session: Session, order_id: uuid.UUID) -> None:
    """The buyer looked again and it is fine: the code works as before."""
    task = _at_the_door(session, order_id)
    task.problem = task.problem_note = task.problem_at = None
    session.commit()


def recorded_by_rider(task: DeliveryTask, problem: DoorProblem) -> None:
    """For a buyer who cannot open the order page. The rider's own note stays the rider's."""
    _record(task, problem, None)


def of_order(session: Session, order_id: uuid.UUID) -> Finding | None:
    """What was wrong with the parcel of the last delivery attempt."""
    tasks = repository.tasks_for_order(session, order_id)
    return finding(tasks[-1]) if tasks else None


def finding(task: DeliveryTask) -> Finding | None:
    if task.problem is None or task.problem_at is None:
        return None
    return Finding(
        problem=task.problem,
        note=task.problem_note,
        at=task.problem_at,
        given_back=task.status is TaskStatus.FAILED,
    )


def _record(task: DeliveryTask, problem: DoorProblem, note: str | None) -> None:
    task.problem = problem
    task.problem_note = (note or "").strip() or None
    task.problem_at = datetime.now(UTC)


def _at_the_door(session: Session, order_id: uuid.UUID) -> DeliveryTask:
    task = repository.lock_latest_task(session, order_id)
    if task is None or task.status is not TaskStatus.ARRIVED:
        raise NotAtTheDoorError()
    return task
