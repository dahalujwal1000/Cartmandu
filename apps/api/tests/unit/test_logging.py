import logging

from app.core.logging import configure_logging


def test_app_logs_reach_a_handler_once() -> None:
    configure_logging()
    configure_logging()
    logger = logging.getLogger("app")
    ours = [h for h in logger.handlers if getattr(h, "_cartmandu_handler", False)]
    assert len(ours) == 1
    assert logger.isEnabledFor(logging.INFO)


def test_log_lines_carry_the_request_id() -> None:
    from app.core.logging import FORMAT, RequestIdFilter
    from app.core.middleware import request_id_var

    record = logging.LogRecord("app.x", logging.INFO, __file__, 1, "hello", None, None)
    token = request_id_var.set("req-123")
    try:
        assert RequestIdFilter().filter(record)
    finally:
        request_id_var.reset(token)
    assert logging.Formatter(FORMAT).format(record).endswith("app.x [req-123]: hello")
    outside = logging.LogRecord("app.x", logging.INFO, __file__, 1, "job", None, None)
    RequestIdFilter().filter(outside)
    assert outside.request_id == "-"  # type: ignore[attr-defined]


def test_failed_queries_keep_their_values_out_of_logs() -> None:
    from app.core.db import get_engine

    assert get_engine().hide_parameters is True
