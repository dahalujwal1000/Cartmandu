import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import i18n from "../i18n";
import { json, mockApi } from "./mockApi";
import { renderApp } from "./renderApp";

afterEach(async () => {
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
  vi.restoreAllMocks();
  await i18n.changeLanguage("en");
});

const RELEASED = {
  at: "2026-12-19T09:00:00Z",
  order_id: "o1",
  order_number: "CM-001001-1",
  kind: "released",
  gross_paisa: 210000,
  commission_paisa: 10500,
  net_paisa: 199500,
  on_hold: null,
  free_on: null,
};
const NOTHING_ON_HOLD = {
  balance_paisa: 199500,
  ready_paisa: 199500,
  on_hold_paisa: 0,
  holds: [],
  released_paisa: 199500,
  clawed_back_paisa: 0,
  commission_paisa: 10500,
  commission_bps: 500,
  held_paisa: 0,
  entries: [RELEASED],
  total: 1,
  next_offset: null,
};
const ON_HOLD = {
  ...NOTHING_ON_HOLD,
  balance_paisa: 1040000,
  ready_paisa: 200000,
  on_hold_paisa: 840000,
  released_paisa: 1140000,
  clawed_back_paisa: 100000,
  held_paisa: 210000,
  holds: [
    { day: "2026-12-26", paisa: 180000, orders: 1 },
    { day: "2026-12-28", paisa: 320000, orders: 2 },
    { day: null, paisa: 340000, orders: 1 },
  ],
  entries: [
    { ...RELEASED, order_id: "o2", on_hold: "return_window", free_on: "2026-12-26" },
    { ...RELEASED, order_id: "o3", on_hold: "return_open" },
    { ...RELEASED, order_id: "o4", on_hold: "dispute_open" },
    RELEASED,
  ],
  total: 4,
};
const DASHBOARD = {
  orders: {
    to_ship: 0,
    last_day: 0,
    failed_delivery: 0,
    on_the_way: 0,
    awaiting_payment: 0,
    returns_and_disputes: 0,
    completed: 4,
    cancelled_or_refunded: 0,
  },
  sales_days: 30,
  sales: [],
  sales_orders: 1,
  sales_gross_paisa: 210000,
  top_products: [],
  listings: { all: 2, low_stock: 0, hidden: 0 },
  low_stock: [],
  restock_alerts: 0,
  record: { orders: 0, good: 0, late: 0, cancelled: 0, returned: 0, poorly_rated: 0 },
  record_from: 10,
};

type Routes = Parameters<typeof mockApi>[0];

function open(path: string, payouts: object, more: Routes = {}) {
  document.cookie = "tcn_csrf=csrf-token-123; path=/";
  mockApi({
    "GET /api/v1/auth/me": () =>
      json({
        id: "s1",
        email: "sa@example.com",
        full_name: "Sita Seller",
        role: "seller",
        is_guest: false,
        seller_profile: { business_name: "Patan Mart", verification_status: "verified" },
      }),
    "GET /api/v1/seller/dashboard": () => json(DASHBOARD),
    "GET /api/v1/seller/payouts": () => json(payouts),
    ...more,
  });
  renderApp(path);
}

describe("what a seller can be paid", () => {
  it("leads with what no buyer can get back, and the sum adds up", async () => {
    open("/seller/payouts", ON_HOLD);

    const ready = await screen.findByText("Ready to pay out");
    expect(ready.nextSibling).toHaveTextContent("Rs. 2,000");
    const sum = screen.getByRole("region", { name: "How it adds up" });
    const rows = within(sum)
      .getAllByRole("term")
      .map((term) => [term.textContent, term.nextSibling?.textContent]);
    expect(rows).toEqual([
      ["Released to you so far", "Rs. 11,400"],
      ["Taken back for returns", "−Rs. 1,000"],
      ["On hold after delivery", "−Rs. 8,400"],
    ]);
  });

  it("lists what is on hold by the day it becomes ready, the undecided last", async () => {
    open("/seller/payouts", ON_HOLD);

    const list = await screen.findByRole("list", { name: "When it becomes ready" });
    const rows = within(list).getAllByRole("listitem");
    // Some browsers write "Sat, 26 Dec", others "Sat 26 Dec".
    expect(rows.map((row) => row.textContent?.replace(/^(\w{3}),/, "$1"))).toEqual([
      "Sat 26 Dec1 orderRs. 1,800",
      "Mon 28 Dec2 ordersRs. 3,200",
      "Return or dispute open1 orderRs. 3,400",
    ]);
    expect(within(rows[2]!).getByRole("link")).toHaveAttribute("href", "/seller/returns");
  });

  it("says at each order why its money is on hold", async () => {
    open("/seller/payouts", ON_HOLD);

    const history = await screen.findByRole("region", { name: "History" });
    const rows = within(history).getAllByRole("listitem");
    expect(rows[0]).toHaveTextContent(/On hold until Sat,? 26 Dec/);
    expect(rows[1]).toHaveTextContent("On hold: the buyer asked for a return");
    expect(rows[2]).toHaveTextContent("On hold: Cartmandu is deciding a dispute");
    expect(rows[3]).not.toHaveTextContent("On hold");
  });

  it("explains the wait when nothing is on hold", async () => {
    open("/seller/payouts", NOTHING_ON_HOLD);

    expect(await screen.findByText(/^Nothing right now\./)).toBeVisible();
    expect(screen.queryByRole("list", { name: "When it becomes ready" })).not.toBeInTheDocument();
    const sum = screen.getByRole("region", { name: "How it adds up" });
    expect(within(sum).queryByText("On hold after delivery")).not.toBeInTheDocument();
  });

  it("speaks Nepali", async () => {
    await i18n.changeLanguage("ne");
    open("/seller/payouts", ON_HOLD);

    expect((await screen.findByText("भुक्तानीका लागि तयार")).nextSibling).toHaveTextContent(
      "रु. २,०००",
    );
    expect(screen.getByRole("list", { name: "कहिले तयार हुन्छ" })).toHaveTextContent("२ अर्डर");
  });

  it("shows on the overview what is ready, not what may still go back", async () => {
    open("/seller", ON_HOLD);

    const ready = await screen.findByText("Ready to pay out");
    expect(ready.nextSibling).toHaveTextContent("Rs. 2,000");
    expect(screen.getByText("Rs. 8,400 on hold")).toBeVisible();
  });
});

describe("the payout history as a file", () => {
  const openWith = (file: () => Response) =>
    open("/seller/payouts", NOTHING_ON_HOLD, { "GET /api/v1/seller/payouts/statement": file });

  it("downloads every line for the shop's own books", async () => {
    openWith(
      () =>
        new Response("date,order\r\n2026-12-19,CM-001001-1\r\n", {
          headers: { "Content-Type": "text/csv; charset=utf-8" },
        }),
    );
    const created = vi.fn<(blob: Blob) => string>(() => "blob:payouts");
    Object.assign(URL, { createObjectURL: created, revokeObjectURL: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    await userEvent.click(await screen.findByRole("button", { name: "Download as a file (CSV)" }));

    await waitFor(() => expect(click).toHaveBeenCalledOnce());
    expect(click.mock.contexts[0]).toHaveProperty("download", "cartmandu-payouts.csv");
    expect(await created.mock.calls[0]![0].text()).toContain("2026-12-19,CM-001001-1");
  });

  it("says so when the file could not be made", async () => {
    openWith(() => json({ code: "internal_error", title: "Error" }, 500));

    await userEvent.click(await screen.findByRole("button", { name: "Download as a file (CSV)" }));

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Download as a file (CSV)" })).toBeEnabled();
  });

  it("offers no file while there is no history", async () => {
    open("/seller/payouts", { ...NOTHING_ON_HOLD, entries: [], total: 0 });

    expect(await screen.findByText(/Nothing released yet/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Download/ })).not.toBeInTheDocument();
  });
});
