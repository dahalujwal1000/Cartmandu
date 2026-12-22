import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { json, mockApi } from "./mockApi";
import { renderApp } from "./renderApp";

/** Seller self-serve ads and analytics (Nepal roadmap N16). */

afterEach(() => {
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

const SELLER = {
  id: "s1",
  email: "s001.seller@example.com",
  full_name: "Sana Seller",
  role: "seller",
  is_guest: false,
  seller_profile: { business_name: "Patan Mart", verification_status: "verified" },
};
const ADMIN = {
  ...SELLER,
  id: "a1",
  email: "admin@example.com",
  role: "admin",
  seller_profile: null,
};

const CAMPAIGN = {
  id: "c1",
  brand: "Patan Mart",
  slot: "home_grid_sponsored",
  is_house: false,
  active: true,
  bid_paisa: 1000,
  daily_budget_paisa: 20000,
  impressions: 40,
  clicks: 3,
  billable_clicks: 2,
  spend_paisa: 2000,
  review_status: "approved",
  review_note: null,
  headline: "",
  href: "/products/kettle",
  advertiser: "Patan Mart",
  product_slugs: ["kettle"],
};

const LISTING = {
  offer_id: "o1",
  product_slug: "kettle",
  name_en: "Electric Kettle",
  name_ne: null,
  brand: null,
  sku: "K1",
  category_slug: "kitchen",
  image: null,
  mrp_paisa: null,
  price_paisa: 200000,
  delivery_fee_paisa: 0,
  stock: 5,
  cod_available: true,
  delivery_days_min: 1,
  delivery_days_max: 2,
  is_active: true,
};

function asSeller(extra: Parameters<typeof mockApi>[0] = {}) {
  document.cookie = "tcn_csrf=csrf-token-123; path=/";
  return mockApi({
    "GET /api/v1/auth/me": () => json(SELLER),
    "GET /api/v1/seller/dashboard": () => json({ restock_alerts: 0 }),
    ...extra,
  });
}

describe("seller ads", () => {
  it("shows each campaign's review and spend, which is never charged", async () => {
    asSeller({
      "GET /api/v1/seller/ads": () =>
        json([
          CAMPAIGN,
          { ...CAMPAIGN, id: "c2", review_status: "pending", spend_paisa: 0 },
          {
            ...CAMPAIGN,
            id: "c3",
            review_status: "rejected",
            review_note: "Pick an in-season product",
          },
        ]),
      "GET /api/v1/seller/products": () => json({ items: [LISTING], next_offset: null }),
    });
    renderApp("/seller/ads");

    expect(await screen.findByRole("heading", { level: 1, name: "Ads" })).toBeVisible();
    const table = await screen.findByRole("table", { name: "Your campaigns" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows[0]).toHaveTextContent("Running");
    expect(rows[0]).toHaveTextContent("Rs. 20");
    expect(rows[1]).toHaveTextContent("Waiting for approval");
    expect(rows[2]).toHaveTextContent("Rejected: Pick an in-season product");
    expect(
      screen.getByText(/Spend is shown for your information. Nothing is charged/),
    ).toBeVisible();
  });

  it("creates a sponsored product campaign for the seller's own listing", async () => {
    const { requests } = asSeller({
      "GET /api/v1/seller/ads": () => json([]),
      "GET /api/v1/seller/products": () => json({ items: [LISTING], next_offset: null }),
      "POST /api/v1/seller/ads": () => json({ ...CAMPAIGN, review_status: "pending" }, 201),
    });
    const user = userEvent.setup();
    renderApp("/seller/ads");

    const form = await screen.findByRole("form", { name: "New campaign" });
    await user.selectOptions(within(form).getByLabelText("Where it shows"), "home_grid_sponsored");
    await user.click(await within(form).findByRole("checkbox", { name: "Electric Kettle" }));
    await user.type(
      within(form).getByLabelText("Shopping area (shown in “Why this ad?”)"),
      "Kitchen",
    );
    await user.clear(within(form).getByLabelText("Bid per click (Rs.)"));
    await user.type(within(form).getByLabelText("Bid per click (Rs.)"), "10");
    await user.clear(within(form).getByLabelText("Daily budget (Rs.)"));
    await user.type(within(form).getByLabelText("Daily budget (Rs.)"), "200");
    await user.click(within(form).getByRole("button", { name: "Send for approval" }));

    expect(await screen.findByText("Sent. An admin checks it before it shows.")).toBeVisible();
    const sent = requests.find((r) => r.method === "POST" && r.url.endsWith("/seller/ads"))!;
    expect(await sent.json()).toEqual({
      slot: "home_grid_sponsored",
      product_slugs: ["kettle"],
      headline: "",
      sub: "",
      audience: "Kitchen",
      bid_paisa: 1000,
      daily_budget_paisa: 20000,
    });
  });
});

describe("seller analytics", () => {
  it("shows views, carts, orders, conversion and returns, for 7 or 30 days", async () => {
    const report = (days: number) => ({
      days,
      rows: [
        {
          product_slug: "kettle",
          name: "Electric Kettle",
          views: days === 7 ? 40 : 120,
          cart_adds: 6,
          orders: 4,
          units: 5,
          revenue_paisa: 1000000,
          conversion: 0.1,
          return_rate: 0.25,
        },
        {
          product_slug: "socks",
          name: "Wool Socks",
          views: 0,
          cart_adds: 0,
          orders: 0,
          units: 0,
          revenue_paisa: 0,
          conversion: null,
          return_rate: null,
        },
      ],
      totals: {
        product_slug: "",
        name: "",
        views: 40,
        cart_adds: 6,
        orders: 4,
        units: 5,
        revenue_paisa: 1000000,
        conversion: 0.1,
        return_rate: 0.25,
      },
      daily: [{ day: "2026-12-22", views: 40, cart_adds: 6, orders: 4, revenue_paisa: 1000000 }],
    });
    const { requests } = asSeller({
      "GET /api/v1/seller/analytics": (r) =>
        json(report(Number(new URL(r.url).searchParams.get("days") ?? 7))),
    });
    const user = userEvent.setup();
    renderApp("/seller/analytics");

    const table = await screen.findByRole("table", { name: "Products, last 7 days" });
    const kettle = within(table).getByRole("row", { name: /Electric Kettle/ });
    expect(kettle).toHaveTextContent("40");
    expect(kettle).toHaveTextContent("10%");
    expect(kettle).toHaveTextContent("25%");
    // Products with no views, carts or orders are folded away until asked for.
    expect(within(table).queryByRole("row", { name: /Wool Socks/ })).toBeNull();
    await user.click(
      screen.getByRole("checkbox", { name: "Show 1 product with no views, carts or orders" }),
    );
    expect(within(table).getByRole("row", { name: /Wool Socks/ })).toHaveTextContent("—");
    // Sorting by a column is announced on its header.
    await user.click(within(table).getByRole("button", { name: "Orders" }));
    expect(within(table).getByRole("columnheader", { name: "Orders" })).toHaveAttribute(
      "aria-sort",
      "descending",
    );

    await user.click(screen.getByRole("radio", { name: "30 days" }));
    expect(await screen.findByRole("table", { name: "Products, last 30 days" })).toHaveTextContent(
      "120",
    );
    await waitFor(() => expect(requests.some((r) => r.url.includes("days=30"))).toBe(true));
  });
});

describe("admin ad review", () => {
  it("approves one campaign and rejects another with a reason", async () => {
    document.cookie = "tcn_csrf=csrf-token-123; path=/";
    let list = [
      { ...CAMPAIGN, id: "c2", review_status: "pending", headline: "Kettles for winter" },
      {
        ...CAMPAIGN,
        id: "c3",
        review_status: "pending",
        brand: "Thamel Crafts",
        advertiser: "Thamel Crafts",
      },
    ];
    const { requests } = mockApi({
      "GET /api/v1/auth/me": () => json(ADMIN),
      "GET /api/v1/admin/overview": () => json({}),
      "GET /api/v1/admin/ads": () => json(list),
      "POST /api/v1/admin/ads/c2/review": () => {
        list = list.map((c) => (c.id === "c2" ? { ...c, review_status: "approved" } : c));
        return json(list);
      },
      "POST /api/v1/admin/ads/c3/review": () => {
        list = list.map((c) => (c.id === "c3" ? { ...c, review_status: "rejected" } : c));
        return json(list);
      },
    });
    const user = userEvent.setup();
    renderApp("/admin/ads");

    const waiting = await screen.findByRole("region", { name: "Waiting for approval" });
    const first = within(waiting).getByRole("article", { name: /Patan Mart/ });
    await user.click(within(first).getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(requests.some((r) => r.url.endsWith("/c2/review"))).toBe(true));

    const second = await within(waiting).findByRole("article", { name: /Thamel Crafts/ });
    await user.type(
      within(second).getByLabelText("Reason for the seller"),
      "Headline is misleading",
    );
    await user.click(within(second).getByRole("button", { name: "Reject" }));
    await waitFor(() => expect(requests.some((r) => r.url.endsWith("/c3/review"))).toBe(true));

    const approve = requests.find((r) => r.url.endsWith("/c2/review"))!;
    expect(await approve.json()).toEqual({ decision: "approve", note: null });
    const reject = requests.find((r) => r.url.endsWith("/c3/review"))!;
    expect(await reject.json()).toEqual({ decision: "reject", note: "Headline is misleading" });
  });
});
