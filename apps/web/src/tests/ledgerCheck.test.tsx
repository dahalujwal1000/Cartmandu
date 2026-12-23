import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { json, mockApi, problem } from "./mockApi";
import { renderApp } from "./renderApp";

afterEach(() => {
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

const ADMIN = {
  id: "a1",
  email: "admin@example.com",
  full_name: "Asha Admin",
  role: "admin",
  is_guest: false,
  seller_profile: null,
};
const FINE = {
  id: "c2",
  checked_at: "2026-12-23T04:15:00Z",
  orders: 18,
  postings: 3,
  debits_paisa: 844_900,
  credits_paisa: 844_900,
  came_in: { buyers_paisa: 461_900, promotion_paisa: 10_000 },
  is_now: { held_paisa: 78_900, sellers_paisa: 373_850, commission_paisa: 19_150, cod_paisa: 0 },
  problem_orders: 0,
  problems: [],
};
const WRONG = {
  ...FINE,
  id: "c3",
  problem_orders: 1,
  problems: [
    {
      order_id: "o1",
      number: "CM-001042-1",
      status: "COMPLETED",
      codes: ["escrow_left", "from_the_future"],
    },
  ],
};
const EARLIER = [{ id: "c1", checked_at: "2026-12-22T04:15:00Z", orders: 17, problem_orders: 2 }];

function open(page: unknown, more = {}) {
  document.cookie = "tcn_csrf=csrf-token-123; path=/";
  const calls = mockApi({
    "GET /api/v1/auth/me": () => json(ADMIN),
    "GET /api/v1/admin/overview": () =>
      json({ pending_sellers: 0, disputes: 0, flagged_orders: 0, ledger_problems: 1 }),
    "GET /api/v1/admin/ledger": () => json(page),
    ...more,
  });
  renderApp("/admin/ledger");
  return calls;
}

describe("the money check", () => {
  it("says that all the money adds up, and shows both sides", async () => {
    open({ latest: FINE, earlier: EARLIER });

    expect(await screen.findByText("All the money adds up")).toBeVisible();
    const cameIn = within(screen.getByRole("region", { name: "What came in" }));
    const isNow = within(screen.getByRole("region", { name: "Where it is now" }));
    expect(cameIn.getByText("Rs. 4,619")).toBeVisible();
    expect(isNow.getByText("Rs. 789")).toBeVisible();
    // The two totals are the same: that is the whole point.
    expect(cameIn.getByText("Rs. 4,719")).toBeVisible();
    expect(isNow.getByText("Rs. 4,719")).toBeVisible();
    expect(isNow.queryByText(/not yet divided/)).toBeNull();
    expect(screen.getByText("2 orders wrong")).toBeVisible();
  });

  it("names the orders that are wrong and what is wrong with them", async () => {
    open({ latest: WRONG, earlier: [] });

    expect(await screen.findByText("The money of 1 order doesn’t add up")).toBeVisible();
    expect(screen.getByRole("link", { name: "Order CM-001042-1" })).toHaveAttribute(
      "href",
      "/admin/orders?q=CM-001042-1",
    );
    expect(screen.getByText("The order has ended, but money is still held for it.")).toBeVisible();
    // A newer API may know more kinds of problem than this page.
    expect(screen.getByText("Something else does not add up.")).toBeVisible();
  });

  it("checks again when asked", async () => {
    const pages = [
      { latest: null, earlier: [] },
      { latest: FINE, earlier: [] },
    ];
    open(null, {
      "GET /api/v1/admin/ledger": () => json(pages[0]),
      "POST /api/v1/admin/ledger/check": () => {
        pages.shift();
        return json(FINE, 201);
      },
    });

    expect(await screen.findByText("Not checked yet")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Check now" }));

    expect(await screen.findByText("All the money adds up")).toBeVisible();
  });

  it("says so when the check fails", async () => {
    open(
      { latest: FINE, earlier: [] },
      { "POST /api/v1/admin/ledger/check": () => problem(500, "internal_error") },
    );

    await userEvent.click(await screen.findByRole("button", { name: "Check now" }));

    expect(await screen.findByRole("alert")).toBeVisible();
    expect(screen.getByText("All the money adds up")).toBeVisible();
  });

  it("is in the menu, with the number of wrong orders", async () => {
    open({ latest: WRONG, earlier: [] });

    expect(await screen.findByRole("link", { name: "Money check 1 waiting" })).toBeVisible();
  });
});
