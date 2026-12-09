import io
import json
import zipfile
from datetime import date, timedelta
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.forecast import (
    CONTEXT,
    FEATURES,
    ForecastModel,
    Smoothing,
    features,
    forest_forecast,
    restock,
    smoothing_forecast,
    smoothing_states,
)
from app.main import create_app
from app.registry import Registry
from training.forecast import retail
from training.forecast.baseline import seasonal_naive
from training.forecast.data import TRAIN, VALIDATION, Series
from training.forecast.evaluate import metrics, origins
from training.synthetic.sales import SalesRules, festival_curve, generate

LABEL = "synthetic data: shows the method works, not real-world accuracy"


# --- synthetic sales ---------------------------------------------------------------------------


def test_sales_are_reproducible_counts() -> None:
    cats = ["Women's Fashion", "Groceries & Pets"] * 20
    a, days, _ = generate(cats, SalesRules(days=120), seed=3)
    b, _, _ = generate(cats, SalesRules(days=120), seed=3)
    assert np.array_equal(a, b)
    assert a.shape == (40, 120) and len(days) == 120
    assert (a >= 0).all() and np.array_equal(a, np.round(a))


def test_new_products_sell_nothing_before_launch() -> None:
    y, _, hidden = generate(["Home & Lifestyle"] * 200, SalesRules(days=400), seed=4)
    launch = np.array(hidden["launch_day"])  # type: ignore[arg-type]
    assert (launch > 0).any()
    for row, day in zip(y, launch, strict=True):
        assert row[:day].sum() == 0


def test_the_festival_comes_earlier_in_the_second_year() -> None:
    rules = SalesRules()
    days = [rules.start + timedelta(days=i) for i in range(rules.days)]
    curve = festival_curve(days, rules)
    first = days[int(np.argmax(curve[:365]))]
    second = days[365 + int(np.argmax(curve[365:]))]
    assert first.timetuple().tm_yday == rules.festival_peak_day
    assert second.timetuple().tm_yday == rules.festival_peak_day + rules.festival_drift_days


def test_clothes_rise_more_than_books_in_the_festival() -> None:
    rules = SalesRules()
    y, days, _ = generate(["Women's Fashion"] * 300 + ["Books & Stationery"] * 300, rules, seed=5)
    peak = int(np.argmax(festival_curve(days, rules)[:365]))
    quiet = slice(100, 130)

    def lift(rows: slice) -> float:
        return float(y[rows, peak - 3 : peak + 4].mean() / y[rows, quiet].mean())

    assert lift(slice(0, 300)) > lift(slice(300, 600)) > 1.0


# --- methods by hand ---------------------------------------------------------------------------


def test_seasonal_naive_repeats_last_week() -> None:
    y = np.arange(21, dtype=float)[None, :]
    assert seasonal_naive(y, 14, 10).tolist() == [[7, 8, 9, 10, 11, 12, 13, 7, 8, 9]]


def test_smoothing_keeps_a_flat_series_flat() -> None:
    y = np.full((2, 60), 3.0)
    states = smoothing_states(y, Smoothing(0.3, 0.05, 0.1), [60])
    assert smoothing_forecast(states[60], 60, 5) == pytest.approx(np.full((2, 5), 3.0))


def test_smoothing_learns_the_weekly_pattern() -> None:
    week = np.array([1.0, 1.0, 1.0, 1.0, 1.0, 4.0, 2.0])
    y = np.tile(week, 12)[None, :]
    states = smoothing_states(y, Smoothing(0.1, 0.0, 0.2), [84])
    assert smoothing_forecast(states[84], 84, 7)[0] == pytest.approx(week, abs=0.05)


def test_features_line_up_with_their_names() -> None:
    hist = np.arange(1, CONTEXT + 1, dtype=float)[None, :]  # day k sold k
    x = dict(zip(FEATURES, features(hist, date(2026, 12, 7), ahead=2)[0], strict=True))
    scale = hist.mean()
    assert x["lag_1"] == pytest.approx(CONTEXT / scale)
    assert x["lag_14"] == pytest.approx((CONTEXT - 13) / scale)
    # The target (2 days ahead, position 30) falls on the weekday of history positions 23, 16, 9
    # and 2 (from 0), which sold 24, 17, 10 and 3.
    assert x["weekday_mean"] == pytest.approx(np.mean([24, 17, 10, 3]) / scale)
    assert x["days_ahead"] == 2
    assert x[f"weekday_{date(2026, 12, 9).weekday()}"] == 1.0


def test_no_recent_sales_means_no_forecast() -> None:
    class Always:
        def predict(self, x: Any) -> Any:
            return np.ones(len(x))

    out = forest_forecast(Always(), np.zeros((3, 40)), date(2026, 1, 1), 5, log=False)
    assert (out == 0).all()
    busy = forest_forecast(Always(), np.full((1, 10), 2.0), date(2026, 1, 1), 3, log=False)
    assert busy.tolist() == [[pytest.approx(10 * 2 / CONTEXT)] * 3]  # padded to CONTEXT days


def test_restock_by_hand() -> None:
    steady = [2.0] * 28
    r = restock([2.0] * 14, steady, stock=10, lead_time=7)
    assert (r.needed, r.reorder_point, r.quantity, r.days_of_cover) == (True, 14.0, 18, 5.0)
    plenty = restock([2.0] * 14, steady, stock=100, lead_time=7)
    assert (plenty.needed, plenty.quantity, plenty.days_of_cover) == (False, 0, 50.0)
    # Bursty sales need safety stock: 1.65 x sd x sqrt(lead time).
    bursty = restock([2.0] * 14, [0.0, 4.0] * 14, stock=10, lead_time=4)
    assert bursty.reorder_point == pytest.approx(8 + 1.65 * 2.0 * 2.0)
    assert restock([0.0] * 14, [0.0] * 28, stock=0, lead_time=7).needed is False


def test_metrics_by_hand() -> None:
    truth = np.zeros((1, 1, 14))
    pred = np.concatenate([np.full(7, 1.0), np.full(7, 3.0)])[None, None, :]
    m = metrics(truth + 2, pred)
    assert (m["mae"], m["mae_week_1"], m["mae_week_2"], m["bias"]) == (1.0, 1.0, 1.0, 0.0)
    assert origins(100, 130) == [100, 107, 114]


def test_split_is_by_calendar() -> None:
    s = Series("x", np.zeros((1, 200)), [date(2026, 1, 1)] * 200, ["a"], "test")
    assert s.cuts == (int(200 * TRAIN), int(200 * (TRAIN + VALIDATION)))


# --- the retail file ---------------------------------------------------------------------------

MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"


def _sheet(rows: list[tuple[Any, ...]]) -> str:
    cells = []
    for r, row in enumerate(rows, start=2):
        invoice, code, qty, serial = row
        cells.append(
            f'<row r="{r}"><c r="A{r}" t="s"><v>{invoice}</v></c>'
            f'<c r="B{r}" t="s"><v>{code}</v></c>'
            f'<c r="D{r}"><v>{qty}</v></c><c r="E{r}"><v>{serial}</v></c></row>'
        )
    return f'<worksheet xmlns="{MAIN}"><sheetData>{"".join(cells)}</sheetData></worksheet>'


def _archive(path: Path, sheet1: str, sheet2: str, strings: list[str]) -> None:
    book = io.BytesIO()
    with zipfile.ZipFile(book, "w") as z:
        sst = "".join(f"<si><t>{s}</t></si>" for s in strings)
        z.writestr("xl/sharedStrings.xml", f'<sst xmlns="{MAIN}">{sst}</sst>')
        z.writestr("xl/worksheets/sheet1.xml", sheet1)
        z.writestr("xl/worksheets/sheet2.xml", sheet2)
    with zipfile.ZipFile(path, "w") as outer:
        outer.writestr("online_retail_II.xlsx", book.getvalue())


def test_retail_keeps_sales_of_products_only(tmp_path: Path) -> None:
    strings = ["489434", "C489435", "85048", "POST", "22041"]
    day1, day2 = 40148.3, 40149.5  # 2009-12-01 and 2009-12-02
    sheet1 = _sheet(
        [(0, 2, 12, day1), (1, 2, 5, day1), (0, 3, 1, day1), (0, 2, -3, day2), (0, 4, 6, day2)]
    )
    sheet2 = _sheet([(0, 2, 99, day2), (0, 4, 4, day2 + 1)])  # first row overlaps sheet 1
    _archive(tmp_path / "r.zip", sheet1, sheet2, strings)
    units = retail.daily_units(tmp_path / "r.zip")
    assert units == {
        (date(2009, 12, 1), "85048"): 12,  # the cancellation (C...) and POST are dropped
        (date(2009, 12, 2), "22041"): 6,  # the negative line is dropped
        (date(2009, 12, 3), "22041"): 4,  # sheet 2 only after sheet 1's last day
    }


def test_retail_refuses_a_document_type(tmp_path: Path) -> None:
    evil = f'<!DOCTYPE x [<!ENTITY a "aaaa">]><worksheet xmlns="{MAIN}"><sheetData/></worksheet>'
    _archive(tmp_path / "r.zip", evil, evil, ["x"])
    with pytest.raises(ValueError, match="document type"):
        retail.daily_units(tmp_path / "r.zip")


# --- training and the service ------------------------------------------------------------------


def test_report_compares_all_methods_on_the_same_windows(forecast: dict[str, Any]) -> None:
    report = json.loads((forecast["root"] / forecast["report"]).read_text())
    assert report["label"] == LABEL
    shop = report["synthetic"]
    assert shop["split"] == "calendar days 70/15/15"
    counts = {m: s["forecasts"] for m, s in shop["test"].items()}
    assert len(set(counts.values())) == 1  # same products, origins and days ahead
    assert set(counts) == {"seasonal_naive", "holt_winters", "forest", "forest_corrected"}
    assert shop["served_choice"] in ("holt_winters", "forest_corrected")
    assert report["retail"].startswith("not run")
    assert report["seed_check"]["seeds"] == [1, 2]
    meta = json.loads(
        (
            forecast["root"] / "artifacts" / forecast["artifact"].replace(".joblib", ".json")
        ).read_text()
    )
    assert meta["label"] == LABEL
    assert meta["baseline_test"] == shop["test"]["seasonal_naive"]


def test_the_served_model_round_trips(forecast: dict[str, Any]) -> None:
    loaded = Registry(forecast["root"] / "artifacts").load().get("forecast")
    assert loaded is not None
    model: ForecastModel = loaded.model
    out = model.forecast([3.0] * 60, date(2026, 12, 8), 14)
    assert len(out) == 14 and all(v >= 0 for v in out)


def client(forecast: dict[str, Any]) -> TestClient:
    return TestClient(create_app(Registry(forecast["root"] / "artifacts").load()))


REQUEST = {
    "seller": "S003",
    "product": "kettle-1",
    "horizon": 14,
    "last_day": "2026-12-08",
    "history": [2, 3, 1, 2, 4, 6, 2] * 8,
    "stock": 5,
    "lead_time_days": 7,
}


def test_forecast_needs_a_model(tmp_path: Path) -> None:
    response = TestClient(create_app(Registry(tmp_path).load())).post("/v1/forecast", json=REQUEST)
    assert response.status_code == 503
    assert response.json() == {"detail": "model_not_loaded"}


def test_forecast_with_a_restock_suggestion(forecast: dict[str, Any]) -> None:
    body = client(forecast).post("/v1/forecast", json=REQUEST).json()
    assert [d["date"] for d in body["forecast"]] == [
        (date(2026, 12, 9) + timedelta(days=i)).isoformat() for i in range(14)
    ]
    assert body["expected_units"] == pytest.approx(
        sum(d["units"] for d in body["forecast"]), abs=0.05
    )
    assert 14 < body["expected_units"] < 60  # about 2.9 a day
    assert body["restock"]["needed"] is True  # 5 in stock, about 20 sold in a week
    assert body["restock"]["quantity"] > 0
    assert body["model_version"].startswith("forecast-1.0.0-")
    full = client(forecast).post("/v1/forecast", json={**REQUEST, "stock": 500}).json()
    assert full["restock"] == {**full["restock"], "needed": False, "quantity": 0}


@pytest.mark.parametrize(
    "change",
    [
        {"horizon": 0},
        {"horizon": 29},
        {"history": []},
        {"history": [-1]},
        {"stock": -1},
        {"history": [1] * 401},
    ],
)
def test_forecast_rejects_bad_requests(forecast: dict[str, Any], change: dict[str, Any]) -> None:
    assert client(forecast).post("/v1/forecast", json={**REQUEST, **change}).status_code == 422


def test_generate_synthetic_writes_every_dataset_out_of_git(tmp_path: Path) -> None:
    from training import generate_synthetic

    written = generate_synthetic.run(tmp_path / "synthetic")
    assert written == {
        "cod_orders.csv": 30_000,
        "shopper_events.csv": 67_700,
        "reviews.csv": 11_124,
        "daily_sales.csv": 695 * 730,
    }
    assert (tmp_path / "synthetic" / ".gitignore").read_text() == "*\n"
    with (tmp_path / "synthetic" / "daily_sales.csv").open() as f:
        assert f.readline().strip() == "product,day,units"


def test_production_publishes_no_docs(monkeypatch: pytest.MonkeyPatch) -> None:
    from fastapi.testclient import TestClient

    from app.main import create_app

    monkeypatch.setenv("APP_ENV", "production")
    client = TestClient(create_app())
    assert client.get("/docs").status_code == 404
    assert client.get("/openapi.json").status_code == 404
    monkeypatch.setenv("APP_ENV", "development")
    assert TestClient(create_app()).get("/docs").status_code == 200
