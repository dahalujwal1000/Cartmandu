import logging

from app.core.logging import configure_logging


def test_app_logs_reach_a_handler_once() -> None:
    configure_logging()
    configure_logging()
    logger = logging.getLogger("app")
    ours = [h for h in logger.handlers if getattr(h, "_cartmandu_handler", False)]
    assert len(ours) == 1
    assert logger.isEnabledFor(logging.INFO)
