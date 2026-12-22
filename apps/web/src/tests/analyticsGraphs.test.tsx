import { act, fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import i18n from "../i18n";
import { axisTicks } from "../lib/axisTicks";
import { json, mockApi } from "./mockApi";
import { renderApp } from "./renderApp";

/** The graphs on the seller's Analytics page: one measure, by day and by product. */

const SELLER = {
  id: "s1",
  email: "s010.seller@example.com",
  full_name: "Sana Seller",
  role: "seller",
  is_guest: false,
  seller_profile: { business_name: "Himalayan Fashion", verification_status: "verified" },
};

const PRICE = 250000;
const figures = (views: number, orders: number) => ({
  views,
  cart_adds: 0,
  orders,
  revenue_paisa: orders * PRICE,
});
const product = (name: string, views: number, orders: number) => ({
  product_slug: name.toLowerCase().replaceAll(" ", "-"),
  name,
  units: orders,
  conversion: views ? orders / views : null,
  return_rate: orders ? 0 : null,
  ...figures(views, orders),
});

const VIEWS = [0, 3, 0, 5, 12, 8, 12];
const ORDERS = [0, 0, 1, 0, 0, 1, 2];
const REPORT = {
  days: 7,
  rows: [
    product("Dhaka Topi", 12, 1),
    product("Electric Kettle", 28, 3),
    product("Wool Socks", 0, 0),
  ],
  totals: { ...product("", 40, 4), product_slug: "" },
  daily: VIEWS.map((views, i) => ({ day: `2026-12-${16 + i}`, ...figures(views, ORDERS[i]!) })),
};

function open(report: object = REPORT) {
  document.cookie = "tcn_csrf=csrf-token-123; path=/";
  mockApi({
    "GET /api/v1/auth/me": () => json(SELLER),
    "GET /api/v1/seller/dashboard": () => json({ restock_alerts: 0 }),
    "GET /api/v1/seller/analytics": () => json(report),
  });
  renderApp("/seller/analytics");
  return userEvent.setup();
}

/** jsdom has no PointerEvent of its own with a position. */
function pointer(type: string, pointerType: string, clientX = 0) {
  const event = new MouseEvent(type, { bubbles: true, clientX });
  Object.defineProperty(event, "pointerType", { value: pointerType });
  return event;
}

afterEach(async () => {
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
  await i18n.changeLanguage("en");
});

describe("seller analytics graphs", () => {
  it("starts with views by day and reads one day at a time with the arrow keys", async () => {
    const user = open();
    const graph = await screen.findByRole("slider", { name: "Views by day" });
    expect(screen.getByText("40 views in the last 7 days")).toBeVisible();

    act(() => graph.focus());
    expect(graph).toHaveAttribute("aria-valuetext", "Tue 22 Dec · 12 views");
    await user.keyboard("{ArrowLeft}");
    expect(graph).toHaveAttribute("aria-valuetext", "Mon 21 Dec · 8 views");
    expect(screen.getByText("Mon 21 Dec · 8 views")).toBeVisible();
    await user.keyboard("{Alt>}{ArrowLeft}{/Alt}"); // the browser's Back
    expect(screen.getByText("Mon 21 Dec · 8 views")).toBeVisible();
    await user.keyboard("{Home}{ArrowLeft}");
    expect(screen.getByText("Wed 16 Dec · 0 views")).toBeVisible();
    await user.keyboard("{End}{ArrowRight}");
    expect(screen.getByText("Tue 22 Dec · 12 views")).toBeVisible();

    await user.tab();
    expect(screen.getByText("40 views in the last 7 days")).toBeVisible();
  });

  it("shows the day under the mouse, and keeps the day a finger chose", async () => {
    open();
    const graph = await screen.findByRole("slider", { name: "Views by day" });
    vi.spyOn(graph, "getBoundingClientRect").mockReturnValue(new DOMRect(100, 0, 700, 144));

    fireEvent(graph, pointer("pointermove", "mouse", 100 + 150));
    expect(screen.getByText("Thu 17 Dec · 3 views")).toBeVisible();
    fireEvent(graph, pointer("pointerout", "mouse"));
    expect(screen.getByText("40 views in the last 7 days")).toBeVisible();

    fireEvent(graph, pointer("pointerdown", "touch", 100 + 450));
    fireEvent(graph, pointer("pointerout", "touch"));
    expect(screen.getByText("Sun 20 Dec · 12 views")).toBeVisible();

    // The browser takes the finger over to scroll the page: no day was meant.
    fireEvent(graph, pointer("pointercancel", "touch"));
    expect(screen.getByText("40 views in the last 7 days")).toBeVisible();
  });

  it("draws both graphs for the chosen measure, best product first", async () => {
    const user = open();
    await user.click(await screen.findByRole("radio", { name: "Orders" }));

    expect(screen.getByRole("slider", { name: "Orders by day" })).toBeVisible();
    const products = () =>
      within(screen.getByRole("list", { name: /by product$/ }))
        .getAllByRole("listitem")
        .map((item) => item.textContent);
    expect(products()).toEqual(["Electric Kettle3", "Dhaka Topi1"]);

    await user.click(screen.getByRole("radio", { name: "Item sales" }));
    expect(screen.getByText("Rs. 10,000 in the last 7 days")).toBeVisible();
    expect(products()).toEqual(["Electric KettleRs. 7,500", "Dhaka TopiRs. 2,500"]);
  });

  it("keeps the chosen measure when the window changes", async () => {
    const user = open();
    await user.click(await screen.findByRole("radio", { name: "Orders" }));
    await user.click(screen.getByRole("radio", { name: "30 days" }));

    expect(await screen.findByRole("slider", { name: "Orders by day" })).toBeVisible();
    expect(screen.getByRole("radio", { name: "Orders" })).toBeChecked();
  });

  it("gives screen readers the same figures as a table, days with none left out", async () => {
    open();
    const table = await screen.findByRole("table", { name: "Views by day" });

    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows.map((row) => row.textContent)).toEqual([
      "Thu 17 Dec3",
      "Sat 19 Dec5",
      "Sun 20 Dec12",
      "Mon 21 Dec8",
      "Tue 22 Dec12",
    ]);
  });

  it("says so when there is nothing to draw for the chosen measure", async () => {
    const user = open();
    await user.click(await screen.findByRole("radio", { name: "Added to cart" }));

    expect(screen.getByText("Nothing was added to a cart in the last 7 days.")).toBeVisible();
    expect(screen.queryByRole("slider")).toBeNull();
  });

  it("draws the five best products and says where the others are", async () => {
    const rows = Array.from({ length: 7 }, (_, i) => product(`Topi ${i + 1}`, 10 - i, 0));
    open({ ...REPORT, rows });
    const list = await screen.findByRole("list", { name: "Views by product" });

    expect(within(list).getAllByRole("listitem")).toHaveLength(5);
    expect(screen.getByText("Top 5. The rest are in the list below.")).toBeVisible();
  });

  it("reads in Nepali with Nepali digits", async () => {
    await i18n.changeLanguage("ne");
    open();
    const graph = await screen.findByRole("slider", { name: "दिनअनुसार हेराइ" });

    expect(screen.getByText("पछिल्ला ७ दिनमा ४० हेराइ")).toBeVisible();
    expect(graph).toHaveAttribute("aria-valuetext", "डिसेम्बर २२, मङ्गल · १२ हेराइ");
  });
});

describe("axis steps", () => {
  it.each([
    [1, [0, 1]],
    [3, [0, 1, 2, 3]],
    [5, [0, 2, 4, 6]],
    [40, [0, 20, 40]],
    [277, [0, 100, 200, 300]],
    [2322000, [0, 1000000, 2000000, 3000000]],
  ])("for a highest value of %i are round and few", (high, ticks) => {
    expect(axisTicks(high)).toEqual(ticks);
  });
});
