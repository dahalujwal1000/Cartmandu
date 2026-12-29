import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { json, mockApi } from "./mockApi";
import { renderApp } from "./renderApp";

const POLICIES = {
  return_window_days: 7,
  return_answer_days: 3,
  return_collect_days: 5,
  payment_timeout_minutes: 30,
  cod_deposit_percent: 10,
  cod_deposit_min_paisa: 10000,
  platform_commission_percent: 5,
  app_oldest_version: 1,
  app_newest_version: 1,
  delivery_zones: [
    { zone: "local", extra_days_min: 0, extra_days_max: 0, surcharge_paisa: 0, cod_allowed: true },
    {
      zone: "remote",
      extra_days_min: 4,
      extra_days_max: 6,
      surcharge_paisa: 25000,
      cod_allowed: false,
    },
  ],
};

describe("the privacy page", () => {
  it("says what the Android app keeps, and who brings its messages", async () => {
    mockApi({ "GET /api/v1/site/policies": () => json(POLICIES) });
    renderApp("/privacy");

    expect(await screen.findByRole("heading", { name: "The Android app" })).toBeVisible();
    const app = screen.getByText(/The app keeps your sign-in/);
    expect(app).toHaveTextContent("only after you turn them on");
    expect(app).toHaveTextContent("Google's service Firebase");
    expect(app).toHaveTextContent("not your name, address, the price or the delivery code");
  });
});
