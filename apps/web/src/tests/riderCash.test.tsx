import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { json, mockApi, problem } from "./mockApi";
import { renderApp } from "./renderApp";

/** Rider cash reconciliation (Nepal roadmap N6). */

afterEach(() => {
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

const RIDER = {
  id: "r1",
  email: "rider1@example.com",
  full_name: "Ram Rider",
  role: "rider",
  is_guest: false,
  seller_profile: null,
};
const ADMIN = { ...RIDER, id: "a1", email: "admin@example.com", full_name: "Asha", role: "admin" };
const ROWS = [
  {
    rider_id: "r2",
    name: "Hari Rider",
    collected_paisa: 2_500_000,
    handed_over_paisa: 0,
    cash_in_hand_paisa: 2_500_000,
    over_limit: true,
    last_handover_at: null,
  },
  {
    rider_id: "r1",
    name: "Ram Rider",
    collected_paisa: 350_000,
    handed_over_paisa: 100_000,
    cash_in_hand_paisa: 250_000,
    over_limit: false,
    last_handover_at: "2026-12-10T12:00:00Z",
  },
];

function rider(cash: Record<string, unknown>) {
  document.cookie = "tcn_csrf=csrf-token-123; path=/";
  return mockApi({
    "GET /api/v1/auth/me": () => json(RIDER),
    "GET /api/v1/rider/tasks": () => json({ items: [] }),
    "GET /api/v1/rider/cash": () => json(cash),
  });
}

describe("rider cash card", () => {
  it("shows the cash in hand on the rider's home", async () => {
    rider({
      collected_paisa: 350_000,
      handed_over_paisa: 100_000,
      cash_in_hand_paisa: 250_000,
      over_limit: false,
      handovers: [],
    });
    renderApp("/rider");

    const card = await screen.findByRole("region", { name: "Cash in hand" });
    await within(card).findByText("Rs. 2,500");
    expect(card).toHaveTextContent("Rs. 2,500");
    expect(card).toHaveTextContent("Collected Rs. 3,500 · handed over Rs. 1,000");
    expect(within(card).queryByRole("alert")).toBeNull();
  });

  it("keeps a retry available when the balance fails", async () => {
    let fail = true;
    document.cookie = "tcn_csrf=csrf-token-123; path=/";
    mockApi({
      "GET /api/v1/auth/me": () => json(RIDER),
      "GET /api/v1/rider/tasks": () => json({ items: [] }),
      "GET /api/v1/rider/cash": () => (fail ? problem(503, "unavailable") : json(ROWS[1])),
    });
    renderApp("/rider");
    const card = within(await screen.findByRole("region", { name: "Cash in hand" }));
    expect(await card.findByRole("alert")).toHaveTextContent("Balance unavailable");
    expect(card.queryByText(/Rs. 0/)).toBeNull();
    fail = false;
    await userEvent.click(card.getByRole("button", { name: "Retry" }));
    expect(await card.findByText("Rs. 2,500")).toBeVisible();
  });

  it("asks the rider to hand over cash past Rs. 20,000", async () => {
    rider({
      collected_paisa: 2_500_000,
      handed_over_paisa: 0,
      cash_in_hand_paisa: 2_500_000,
      over_limit: true,
      handovers: [],
    });
    renderApp("/rider");

    const card = await screen.findByRole("region", { name: "Cash in hand" });
    expect(await within(card).findByRole("alert")).toHaveTextContent(
      "You carry more than Rs. 20,000. Hand the cash over at the hub today.",
    );
  });
});

describe("admin rider cash", () => {
  function admin(extra: Parameters<typeof mockApi>[0] = {}) {
    document.cookie = "tcn_csrf=csrf-token-123; path=/";
    return mockApi({
      "GET /api/v1/auth/me": () => json(ADMIN),
      "GET /api/v1/admin/overview": () =>
        json({ pending_sellers: 0, disputes: 0, flagged_orders: 0, held_reviews: 0 }),
      "GET /api/v1/admin/rider-cash": () => json(ROWS),
      ...extra,
    });
  }

  it("lists riders with the most cash first and flags those over the limit", async () => {
    admin();
    renderApp("/admin/rider-cash");

    const table = await screen.findByRole("table", { name: "Cash each rider carries" });
    const [hari, ram] = within(table).getAllByRole("row").slice(1);
    expect(hari).toHaveTextContent("Hari Rider");
    expect(hari).toHaveTextContent("Rs. 25,000");
    expect(hari).toHaveTextContent("Over Rs. 20,000");
    expect(ram).not.toHaveTextContent("Over Rs. 20,000");
  });

  it("records a handover in rupees with an idempotency key", async () => {
    const { requests } = admin({
      "POST /api/v1/admin/rider-cash/r1/handovers": () =>
        json({ id: "h1", amount_paisa: 150_000, note: "Evening", at: "2026-12-11T12:00:00Z" }, 201),
    });
    const user = userEvent.setup();
    renderApp("/admin/rider-cash");
    const table = await screen.findByRole("table", { name: "Cash each rider carries" });
    const ram = within(table).getAllByRole("row")[2]!;

    await user.type(
      within(ram).getByRole("spinbutton", { name: "Amount for Ram Rider (Rs.)" }),
      "1500",
    );
    await user.type(within(ram).getByRole("textbox", { name: "Note for Ram Rider" }), "Evening");
    await user.click(within(ram).getByRole("button", { name: "Record handover" }));

    expect(requests.some((r) => r.method === "POST")).toBe(false);
    expect(ram).toHaveTextContent("Record Rs. 1,500 from Ram Rider?");
    await user.click(within(ram).getByRole("button", { name: "Cancel" }));
    await user.click(within(ram).getByRole("button", { name: "Record handover" }));
    await user.click(within(ram).getByRole("button", { name: "Confirm handover" }));
    await waitFor(() => expect(requests.some((r) => r.method === "POST")).toBe(true));
    const post = requests.find((r) => r.method === "POST")!;
    expect(await post.json()).toEqual({ amount_paisa: 150_000, note: "Evening" });
    expect(post.headers.get("Idempotency-Key")).toMatch(/^[0-9a-f-]{36}$/);
    expect(await screen.findByText("Recorded Rs. 1,500 from Ram Rider.")).toBeInTheDocument();
  });

  it("keeps the same key and exact paisa when retrying a failed handover", async () => {
    let fail = true;
    const { requests } = admin({
      "POST /api/v1/admin/rider-cash/r1/handovers": () =>
        fail ? problem(503, "unavailable") : json({ amount_paisa: 1001 }, 201),
    });
    const user = userEvent.setup();
    renderApp("/admin/rider-cash");
    const table = await screen.findByRole("table");
    const ram = within(within(table).getAllByRole("row")[2]!);
    await user.type(ram.getByRole("spinbutton"), "10.01");
    await user.click(ram.getByRole("button", { name: "Record handover" }));
    await user.click(ram.getByRole("button", { name: "Confirm handover" }));
    await ram.findByRole("alert");
    fail = false;
    await user.click(ram.getByRole("button", { name: "Confirm handover" }));
    expect(await screen.findByText("Recorded Rs. 10.01 from Ram Rider.")).toBeVisible();
    const posts = requests.filter((r) => r.method === "POST");
    expect(posts).toHaveLength(2);
    expect(posts[0]!.headers.get("Idempotency-Key")).toBe(posts[1]!.headers.get("Idempotency-Key"));
    expect(await posts[1]!.json()).toEqual({ amount_paisa: 1001, note: null });
  });

  it("explains a handover that was already recorded with another amount", async () => {
    admin({
      "POST /api/v1/admin/rider-cash/r1/handovers": () => problem(409, "idempotency_key_reused"),
    });
    const user = userEvent.setup();
    renderApp("/admin/rider-cash");
    const table = await screen.findByRole("table", { name: "Cash each rider carries" });
    const ram = within(table).getAllByRole("row")[2]!;

    await user.type(within(ram).getByRole("spinbutton"), "2000");
    await user.click(within(ram).getByRole("button", { name: "Record handover" }));
    await user.click(within(ram).getByRole("button", { name: "Confirm handover" }));

    expect(await within(ram).findByRole("alert")).toHaveTextContent(
      "This handover was already recorded with a different amount.",
    );
  });

  it("explains a handover larger than the cash in hand", async () => {
    admin({
      "POST /api/v1/admin/rider-cash/r1/handovers": () => problem(409, "handover_exceeds_cash"),
    });
    const user = userEvent.setup();
    renderApp("/admin/rider-cash");
    const table = await screen.findByRole("table", { name: "Cash each rider carries" });
    const ram = within(table).getAllByRole("row")[2]!;

    await user.type(
      within(ram).getByRole("spinbutton", { name: "Amount for Ram Rider (Rs.)" }),
      "9999",
    );
    expect(within(ram).getByRole("button", { name: "Record handover" })).toBeDisabled();
    expect(within(ram).getByRole("alert")).toHaveTextContent(
      "That is more than the cash this rider is carrying.",
    );
    const amount = within(ram).getByRole("spinbutton");
    await user.clear(amount);
    await user.type(amount, "2000");
    await user.click(within(ram).getByRole("button", { name: "Record handover" }));
    await user.click(within(ram).getByRole("button", { name: "Confirm handover" }));
    expect(await within(ram).findByRole("alert")).toHaveTextContent(
      "That is more than the cash this rider is carrying.",
    );
  });
});
