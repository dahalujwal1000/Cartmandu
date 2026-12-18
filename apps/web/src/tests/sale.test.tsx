import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { json, mockApi, problem } from "./mockApi";
import { renderApp } from "./renderApp";

/** Festival sales with a countdown (Nepal roadmap N9, ADR 0034). */

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const at = (fromNow: number) => new Date(Date.now() + fromNow).toISOString();

const RUNNING = {
  id: "e1",
  slug: "dashain-sale",
  name_en: "Dashain Sale",
  name_ne: "दशैं सेल",
  starts_at: at(-HOUR),
  ends_at: at(2 * DAY + 3 * HOUR + 30 * MINUTE),
  status: "running",
};
const UPCOMING = {
  ...RUNNING,
  id: "e2",
  slug: "tihar-sale",
  name_en: "Tihar Sale",
  starts_at: at(DAY + 5 * HOUR + 30 * MINUTE),
  ends_at: at(4 * DAY),
  status: "upcoming",
};
const ITEM = {
  product: {
    id: "p1",
    slug: "kettle",
    name_en: "Electric Kettle",
    name_ne: null,
    brand: null,
    category: { slug: "kitchen", name_en: "Kitchen", name_ne: null },
    best_price_paisa: 200_000,
    mrp_paisa: null,
    offer_count: 1,
    in_stock: true,
    cod_available: true,
    image: null,
    rating_average: null,
    rating_count: 0,
  },
  offer_id: "of1",
  seller_name: "Patan Mart",
  sale_price_paisa: 180_000,
  regular_price_paisa: 200_000,
  units_left: 2,
};

afterEach(() => {
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

describe("festival sale on the home page", () => {
  it("features available sale photos ahead of the desktop collection", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({
      matches: q === "(width >= 48rem)",
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    try {
      const product = { ...ITEM.product, image: { source: "abo", thumb: "/kettle.webp" } };
      const fallback = (slug: string, stock: number) =>
        json({
          slug,
          name_en: slug,
          images: [{ source: "abo", thumb: slug + ".webp" }],
          variants: [{ offers: [{ stock }] }],
        });
      mockApi({
        "GET /api/v1/products/solimo-25-ltrs-green-casual-backpack": () => fallback("backpack", 2),
        "GET /api/v1/products/symbol-mens-red-sneakers": () => fallback("sneakers", 3),
        "GET /api/v1/products/amazon-basics-volume-limited-wired-over-ear-headphones-for-kids-with-two-ports-for-sharing":
          () => fallback("sold-out", 0),
        "GET /api/v1/sales/current": () => json([RUNNING]),
        "GET /api/v1/sales/dashain-sale": () =>
          json({
            event: RUNNING,
            items: [
              { ...ITEM, product, units_left: 0 },
              { ...ITEM, product },
              { ...ITEM, product },
            ],
          }),
      });
      renderApp("/");
      const photo = await screen.findByRole("img", { name: "Electric Kettle" });
      expect(photo.closest("a")).toHaveAttribute("href", "/products/kettle?offer=of1");
      await waitFor(() => expect(document.querySelectorAll(".showcase a")).toHaveLength(3));
      expect(screen.queryByRole("img", { name: "sold-out" })).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it("applies the running theme and keeps upcoming artwork out of the homepage", async () => {
    mockApi({
      "GET /api/v1/sales/current": () =>
        json([
          { ...UPCOMING, theme: "christmas" },
          { ...RUNNING, theme: "dashain" },
        ]),
    });
    renderApp("/");
    expect(await screen.findByRole("region", { name: "Dashain Sale" })).toHaveAttribute(
      "data-theme",
      "dashain",
    );
    expect(document.querySelector('[data-theme="christmas"]')).toBeNull();
  });
  it("pauses festival motion across the homepage and resumes from either control", async () => {
    mockApi({ "GET /api/v1/sales/current": () => json([{ ...RUNNING, theme: "christmas" }]) });
    const user = userEvent.setup();
    renderApp("/");
    const banner = await screen.findByRole("region", { name: "Dashain Sale" });
    await user.click(within(banner).getByRole("button", { name: "Pause festival animations" }));
    const play = screen.getAllByRole("button", { name: "Play festival animations" });
    expect(play).toHaveLength(2);
    await user.click(play[0]!);
    expect(within(banner).getByRole("button", { name: "Pause festival animations" })).toBeVisible();
  });
  it("shows a countdown banner, not an ad, that links to the sale", async () => {
    mockApi({ "GET /api/v1/sales/current": () => json([RUNNING, UPCOMING]) });
    renderApp("/");

    const banner = await screen.findByRole("region", { name: "Dashain Sale" });
    expect(within(banner).getByText("Ends in")).toBeVisible();
    expect(within(banner).getByRole("timer")).toHaveTextContent(/^2d 03h (29|30)m/);
    expect(within(banner).getByRole("link", { name: "Shop the sale" })).toHaveAttribute(
      "href",
      "/sale/dashain-sale",
    );
    expect(within(banner).queryByText("Ad")).toBeNull();
    expect(within(banner).queryByText("Sponsored")).toBeNull();
  });

  it("counts down to an upcoming sale", async () => {
    mockApi({ "GET /api/v1/sales/current": () => json([UPCOMING]) });
    renderApp("/");

    const banner = await screen.findByRole("region", { name: "Tihar Sale" });
    expect(within(banner).getByText("Starts in")).toBeVisible();
    expect(within(banner).getByRole("timer")).toHaveTextContent(/^1d 05h (29|30)m/);
  });
});

describe("sale page", () => {
  it("lists each offer at its sale price against its regular price", async () => {
    mockApi({
      "GET /api/v1/sales/dashain-sale": () => json({ event: RUNNING, items: [ITEM] }),
    });
    renderApp("/sale/dashain-sale");

    expect(await screen.findByRole("heading", { level: 1, name: "Dashain Sale" })).toBeVisible();
    expect(screen.getByRole("timer")).toHaveTextContent(/^2d 03h/);
    const card = (await screen.findAllByRole("listitem")).find((li) =>
      li.textContent?.includes("Electric Kettle"),
    )!;
    expect(card.querySelector("strong")).toHaveTextContent("Rs. 1,800");
    expect(card.querySelector("s")).toHaveTextContent("Rs. 2,000");
    expect(card).toHaveTextContent("Patan Mart");
    expect(within(card).getByRole("link", { name: "Electric Kettle" })).toHaveAttribute(
      "href",
      "/products/kettle?offer=of1",
    );
    expect(card).toHaveTextContent("10% off");
    expect(card).toHaveTextContent("2 left at this price");
  });

  it("removes expired pricing even if the API still includes offers", async () => {
    mockApi({
      "GET /api/v1/sales/dashain-sale": () =>
        json({ event: { ...RUNNING, status: "ended" }, items: [ITEM] }),
    });
    renderApp("/sale/dashain-sale");
    expect(await screen.findByRole("link", { name: "Explore current deals" })).toHaveAttribute(
      "href",
      "/deals",
    );
    expect(screen.queryByText("Electric Kettle")).toBeNull();
  });
  it("refreshes an open page when the sale expires", async () => {
    let calls = 0;
    mockApi({
      "GET /api/v1/sales/dashain-sale": () =>
        json({
          event: { ...RUNNING, ends_at: at(200), status: ++calls === 1 ? "running" : "ended" },
          items: [ITEM],
        }),
    });
    renderApp("/sale/dashain-sale");
    expect(await screen.findByText("Electric Kettle")).toBeVisible();
    expect(await screen.findByText("Explore current deals")).toBeVisible();
    expect(screen.queryByText("Electric Kettle")).toBeNull();
  });
  it("labels upcoming prices without suggesting scarcity", async () => {
    mockApi({ "GET /api/v1/sales/tihar-sale": () => json({ event: UPCOMING, items: [ITEM] }) });
    renderApp("/sale/tihar-sale");
    expect(await screen.findByText("Upcoming price")).toBeVisible();
    expect(screen.queryByText(/left at this price/)).toBeNull();
  });
  it("filters participating products and sorts by the actual sale price", async () => {
    const product = {
      ...ITEM.product,
      id: "p2",
      name_en: "Lamp",
      slug: "lamp",
      category: { slug: "lighting", name_en: "Lighting", name_ne: null },
    };
    mockApi({
      "GET /api/v1/sales/dashain-sale": () =>
        json({
          event: RUNNING,
          items: [
            ITEM,
            {
              ...ITEM,
              product,
              offer_id: "second",
              sale_price_paisa: 95000,
              regular_price_paisa: 100000,
            },
          ],
        }),
    });
    const user = userEvent.setup();
    renderApp("/sale/dashain-sale");
    const main = within(screen.getByRole("main"));
    await user.selectOptions(await main.findByRole("combobox", { name: "Sort by" }), "price_asc");
    expect(main.getAllByRole("listitem")[0]).toHaveTextContent("Lamp");
    await user.selectOptions(main.getByRole("combobox", { name: "All categories" }), "kitchen");
    expect(main.queryByText("Lamp")).toBeNull();
    expect(main.getByText("Electric Kettle")).toBeVisible();
  });

  it("says so when the sale does not exist", async () => {
    mockApi({ "GET /api/v1/sales/no-such": () => problem(404, "sale_not_found") });
    renderApp("/sale/no-such");

    expect(await screen.findByText("This sale doesn't exist or has been removed.")).toBeVisible();
  });
});

const SELLER = {
  id: "s1",
  email: "sa@example.com",
  full_name: "Sita Seller",
  role: "seller",
  is_guest: false,
  seller_profile: { business_name: "Patan Mart", verification_status: "verified" },
};
const KETTLE = {
  offer_id: "of1",
  product_slug: "kettle",
  name_en: "Electric Kettle",
  name_ne: null,
  brand: null,
  sku: "K-1",
  category_slug: "kitchen",
  image: null,
  mrp_paisa: null,
  price_paisa: 200_000,
  delivery_fee_paisa: 0,
  stock: 8,
  cod_available: true,
  delivery_days_min: 2,
  delivery_days_max: 4,
  is_active: true,
  low_stock: false,
  updated_at: "2026-12-08T06:00:00Z",
  photos: [],
  can_edit_photos: false,
};

function seller(extra: Parameters<typeof mockApi>[0] = {}) {
  document.cookie = "tcn_csrf=csrf-token-123; path=/";
  return mockApi({
    "GET /api/v1/auth/me": () => json(SELLER),
    "GET /api/v1/seller/dashboard": () => json({ restock_alerts: 0 }),
    "GET /api/v1/seller/sales": () => json([{ event: RUNNING, offers: [] }]),
    "GET /api/v1/seller/products": () =>
      json({
        items: [KETTLE],
        total: 1,
        counts: { all: 1, low_stock: 0, hidden: 0 },
        next_offset: null,
      }),
    ...extra,
  });
}

describe("seller opt-in", () => {
  it("puts a listing in a sale at the seller's own price", async () => {
    const { requests } = seller({
      "POST /api/v1/seller/sales/e1/offers": () =>
        json(
          {
            offer_id: "of1",
            product_name: "Electric Kettle",
            sale_price_paisa: 180_000,
            regular_price_paisa: 200_000,
            unit_cap: 5,
            units_sold: 0,
          },
          201,
        ),
    });
    const user = userEvent.setup();
    renderApp("/seller/sales");

    const sale = await screen.findByRole("region", { name: "Dashain Sale" });
    await within(sale).findByRole("option", { name: "Electric Kettle (Rs. 2,000)" });
    await user.selectOptions(within(sale).getByRole("combobox", { name: "Listing" }), "of1");
    await user.type(within(sale).getByRole("spinbutton", { name: "Sale price (Rs.)" }), "1950");
    await user.type(within(sale).getByRole("spinbutton", { name: "Units at this price" }), "5");
    await user.click(within(sale).getByRole("button", { name: "Join the sale" }));

    expect(
      within(sale).getByText("Set a sale price at least 5% below Rs. 2,000 (Rs. 1,900 or less)."),
    ).toBeVisible();
    expect(requests.some((r) => r.method === "POST")).toBe(false);

    await user.clear(within(sale).getByRole("spinbutton", { name: "Sale price (Rs.)" }));
    await user.type(within(sale).getByRole("spinbutton", { name: "Sale price (Rs.)" }), "1800");
    await user.click(within(sale).getByRole("button", { name: "Join the sale" }));

    await waitFor(() => expect(requests.some((r) => r.method === "POST")).toBe(true));
    const post = requests.find((r) => r.method === "POST")!;
    expect(await post.json()).toEqual({ offer_id: "of1", sale_price_paisa: 180_000, unit_cap: 5 });
    expect(
      await within(sale).findByText("Electric Kettle joins Dashain Sale at Rs. 1,800."),
    ).toBeVisible();
  });

  it("explains a listing already in the sale", async () => {
    seller({
      "POST /api/v1/seller/sales/e1/offers": () => problem(409, "already_in_sale"),
    });
    const user = userEvent.setup();
    renderApp("/seller/sales");

    const sale = await screen.findByRole("region", { name: "Dashain Sale" });
    await within(sale).findByRole("option", { name: "Electric Kettle (Rs. 2,000)" });
    await user.selectOptions(within(sale).getByRole("combobox", { name: "Listing" }), "of1");
    await user.type(within(sale).getByRole("spinbutton", { name: "Sale price (Rs.)" }), "1800");
    await user.type(within(sale).getByRole("spinbutton", { name: "Units at this price" }), "5");
    await user.click(within(sale).getByRole("button", { name: "Join the sale" }));

    expect(await within(sale).findByRole("alert")).toHaveTextContent(
      "This listing is already in the sale.",
    );
  });
});

const ADMIN = {
  id: "a1",
  email: "admin@example.com",
  full_name: "Asha Admin",
  role: "admin",
  is_guest: false,
  seller_profile: null,
};

function admin(extra: Parameters<typeof mockApi>[0] = {}) {
  document.cookie = "tcn_csrf=csrf-token-123; path=/";
  return mockApi({
    "GET /api/v1/auth/me": () => json(ADMIN),
    "GET /api/v1/admin/overview": () =>
      json({ pending_sellers: 0, disputes: 0, flagged_orders: 0, held_reviews: 0 }),
    "GET /api/v1/admin/sales": () => json([RUNNING]),
    ...extra,
  });
}

describe("admin sales", () => {
  it("creates a sale from the form", async () => {
    const { requests } = admin({
      "POST /api/v1/admin/sales": () => json({ ...UPCOMING, name_en: "Tihar Sale" }, 201),
    });
    const user = userEvent.setup();
    renderApp("/admin/sales");

    expect(screen.queryByLabelText("Name (English)")).toBeNull();
    await user.click(await screen.findByRole("button", { name: "Create sale" }));
    await user.type(await screen.findByRole("textbox", { name: "Name (English)" }), "Tihar Sale");
    await user.type(screen.getByRole("textbox", { name: "Name (Nepali, optional)" }), "तिहार सेल");
    await user.click(screen.getByRole("radio", { name: "Tihar" }));
    fireEvent.change(screen.getByLabelText("Starts"), { target: { value: "2035-12-20T06:00" } });
    fireEvent.change(screen.getByLabelText("Ends"), { target: { value: "2035-12-25T23:00" } });
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Create sale" }),
    );

    await waitFor(() => expect(requests.some((r) => r.method === "POST")).toBe(true));
    const post = requests.find((r) => r.method === "POST")!;
    expect(await post.json()).toEqual({
      name_en: "Tihar Sale",
      theme: "tihar",
      name_ne: "तिहार सेल",
      starts_at: new Date("2035-12-20T06:00+05:45").toISOString(),
      ends_at: new Date("2035-12-25T23:00+05:45").toISOString(),
    });
    expect(await screen.findByText("Created Tihar Sale.")).toBeVisible();
  });

  it("applies artwork to a running sale without resubmitting dates", async () => {
    const { requests } = admin({
      "PATCH /api/v1/admin/sales/e1/theme": () => json({ ...RUNNING, theme: "dashain" }),
    });
    const user = userEvent.setup();
    renderApp("/admin/sales");
    await user.click(await screen.findByRole("button", { name: "Manage Dashain Sale" }));
    await user.click(screen.getByText("Change theme"));
    expect(screen.getAllByRole("radio")).toHaveLength(10);
    await user.click(screen.getByRole("radio", { name: "Dashain" }));
    expect(document.querySelector('[data-theme="dashain"] svg')).not.toBeNull();
    await user.click(screen.getByRole("button", { name: "Apply theme" }));
    expect(await screen.findByText("Theme saved for Dashain Sale.")).toBeVisible();
    expect(await requests.find((r) => r.method === "PATCH")?.json()).toEqual({ theme: "dashain" });
  });
  it("searches and edits an upcoming event", async () => {
    const { requests } = admin({
      "GET /api/v1/admin/sales": () => json([RUNNING, UPCOMING]),
      "PATCH /api/v1/admin/sales/e2": () => json({ ...UPCOMING, name_en: "Updated sale" }),
    });
    const user = userEvent.setup();
    renderApp("/admin/sales");
    await user.type(await screen.findByRole("searchbox", { name: "Search sales" }), "Tihar");
    expect(screen.queryByText("Dashain Sale")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Manage Tihar Sale" }));
    expect(screen.getByText("Cancel sale")).toBeVisible();
    await user.click(screen.getByText("Edit sale"));
    const name = screen.getByLabelText("Name (English)");
    await user.clear(name);
    await user.type(name, "Updated sale");
    await user.click(screen.getByText("Save changes"));
    expect(await screen.findByText("Updated Updated sale.")).toBeVisible();
    expect(requests.filter((r) => r.method === "PATCH")).toHaveLength(1);
  });

  it("ends a running sale after a confirmation", async () => {
    const { requests } = admin({
      "POST /api/v1/admin/sales/e1/end": () => json({ ...RUNNING, status: "ended" }),
    });
    const user = userEvent.setup();
    renderApp("/admin/sales");

    const table = await screen.findByRole("table", { name: "Festival sales" });
    const row = within(table).getAllByRole("row")[1]!;
    expect(row).toHaveTextContent("Dashain Sale");
    expect(row).toHaveTextContent("Running");
    await user.click(within(row).getByRole("button", { name: "Manage Dashain Sale" }));
    await user.click(screen.getByRole("button", { name: "End now" }));
    expect(requests.some((r) => r.method === "POST")).toBe(false);
    await user.click(screen.getByRole("button", { name: "Yes, end it" }));

    await waitFor(() => expect(requests.some((r) => r.method === "POST")).toBe(true));
    expect(await screen.findByText("Ended Dashain Sale. Prices are back to normal.")).toBeVisible();
  });
});
