import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { json, mockApi, problem } from "./mockApi";
import { renderApp } from "./renderApp";

const SHOP = {
  slug: "patan-mart",
  name: "Patan Mart",
  verified: true,
  member_since: "2026-01-15T00:00:00Z",
  ships_from_district: "Lalitpur",
  rating_average: 4.5,
  rating_count: 12,
  orders_completed: 40,
  cancellation_rate: { value: 0.05, out_of: 40 },
  on_time_rate: null,
};

const PRODUCT = {
  id: "p1",
  slug: "kettle",
  name_en: "Electric Kettle",
  name_ne: null,
  brand: "Himali",
  category: { slug: "kitchen", name_en: "Kitchen", name_ne: null },
  best_price_paisa: 210000,
  mrp_paisa: null,
  offer_count: 1,
  in_stock: true,
  cod_available: true,
  image: null,
};

const POLICIES = {
  return_window_days: 7,
  return_answer_days: 3,
  return_collect_days: 5,
  payment_timeout_minutes: 30,
  cod_deposit_percent: 10,
  cod_deposit_min_paisa: 10000,
  platform_commission_percent: 5,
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

const SELLER = {
  id: "s1",
  email: "sa@example.com",
  full_name: "Sita Seller",
  phone: null,
  role: "seller",
  is_guest: false,
  seller_profile: { business_name: "Patan Mart", verification_status: "verified" },
};

const REVIEW = {
  id: "r1",
  rating: 4,
  title: "Boils fast",
  body: "Good kettle, a bit loud.",
  author_name: "Maya G.",
  created_at: "2026-12-01T10:00:00Z",
  edited: false,
  helpful_count: 0,
  status: "published",
  photos: [],
  seller_reply: null,
  product_slug: "kettle",
  product_name: "Electric Kettle",
};

afterEach(() => {
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

describe("shop page", () => {
  it("shows the track record and only the rates with enough orders", async () => {
    const { requests } = mockApi({
      "GET /api/v1/shops/patan-mart": () => json(SHOP),
      "GET /api/v1/products": () => json({ items: [PRODUCT], next_cursor: null }),
    });
    renderApp("/shops/patan-mart");

    expect(await screen.findByRole("heading", { level: 1, name: "Patan Mart" })).toBeVisible();
    expect(screen.getByText("4.5 out of 5 (12 reviews)")).toBeVisible();
    expect(screen.getByText("5% of 40")).toBeVisible();
    expect(screen.getByText("Too few orders to tell")).toBeVisible();
    expect(screen.getByText("Ships from Lalitpur")).toBeVisible();
    expect(await screen.findByText("Electric Kettle")).toBeVisible();
    const list = requests.find((r) => new URL(r.url).pathname === "/api/v1/products");
    expect(new URL(list!.url).searchParams.get("seller")).toBe("patan-mart");
  });

  it("says when a shop does not exist", async () => {
    mockApi({
      "GET /api/v1/shops/gone": () => problem(404, "shop_not_found"),
    });
    renderApp("/shops/gone");
    expect(await screen.findByText("This shop does not exist or is closed.")).toBeVisible();
  });
});

describe("policy pages", () => {
  it("quote the figures from the API and say it is a student project", async () => {
    mockApi({ "GET /api/v1/site/policies": () => json(POLICIES) });
    renderApp("/returns-policy");
    expect(await screen.findByRole("heading", { level: 1, name: "Returns policy" })).toBeVisible();
    expect(await screen.findByText(/for 7 days after delivery/)).toBeVisible();
    expect(screen.getByText(/answers within 3 days.* they have 5 days to get/)).toBeVisible();
    expect(screen.getByText(/student project/)).toBeVisible();
  });

  it("lists delivery areas on the help page and links them from the footer", async () => {
    mockApi({ "GET /api/v1/site/policies": () => json(POLICIES) });
    renderApp("/help");
    const table = await screen.findByRole("table");
    expect(within(table).getByText("Remote district")).toBeVisible();
    expect(within(table).getByText("+4 to 6 days")).toBeVisible();
    const search = screen.getByRole("searchbox", { name: "Search help" });
    const user = userEvent.setup();
    await user.type(search, "zzzz");
    expect(screen.getByText(/No matching topics/)).toBeVisible();
    await user.clear(search);
    await user.type(search, "remote");
    expect(screen.getByRole("table")).toBeVisible();
    const footer = screen.getByRole("navigation", { name: "More of Cartmandu" });
    expect(within(footer).getByRole("link", { name: "Terms of use" })).toHaveAttribute(
      "href",
      "/terms",
    );
  });
});

describe("seller replies", () => {
  it("posts a reply to a review", async () => {
    document.cookie = "tcn_csrf=csrf-token-123; path=/";
    const { requests } = mockApi({
      "GET /api/v1/auth/me": () => json(SELLER),
      "GET /api/v1/seller/reviews": () => json({ items: [REVIEW], total: 1, next_offset: null }),
      "PUT /api/v1/seller/reviews/r1/reply": () =>
        json({
          ...REVIEW,
          seller_reply: {
            body: "Thank you, Maya!",
            replied_at: "2026-12-02T00:00:00Z",
            shop_name: "Patan Mart",
          },
        }),
    });
    const user = userEvent.setup();
    renderApp("/seller/reviews");

    expect(await screen.findByText("Good kettle, a bit loud.")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Reply" }));
    await user.type(screen.getByLabelText("Your reply"), "Thank you, Maya!");
    await user.click(screen.getByRole("button", { name: "Post reply" }));

    const put = requests.find((r) => r.method === "PUT");
    expect(await put!.json()).toEqual({ body: "Thank you, Maya!" });
  });
});
