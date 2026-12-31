import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import i18n from "../i18n";
import { json, mockApi, problem } from "./mockApi";
import { renderApp } from "./renderApp";

afterEach(() => {
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
  vi.restoreAllMocks();
});

const SELLER = {
  id: "s1",
  email: "sa@example.com",
  full_name: "Sita Seller",
  role: "seller",
  is_guest: false,
  seller_profile: { business_name: "Patan Mart", verification_status: "verified" },
};
const PENDING = {
  ...SELLER,
  seller_profile: { business_name: "Patan Mart", verification_status: "pending" },
};

const KETTLE = {
  offer_id: "of1",
  product_slug: "kettle",
  name_en: "Electric Kettle",
  name_ne: null,
  brand: "Himali",
  sku: "K-1",
  variant_attributes: {},
  category_slug: "home-kitchen",
  image: null,
  mrp_paisa: 250000,
  price_paisa: 200000,
  delivery_fee_paisa: 10000,
  stock: 8,
  cod_available: true,
  delivery_days_min: 2,
  delivery_days_max: 4,
  is_active: true,
  low_stock: false,
  updated_at: "2026-12-08T06:00:00Z",
};
const TIFFIN = {
  ...KETTLE,
  offer_id: "of2",
  product_slug: "tiffin",
  name_en: "Tiffin box",
  sku: "T-1",
  mrp_paisa: null,
  price_paisa: 90000,
  delivery_fee_paisa: 0,
  stock: 3,
  is_active: false,
  low_stock: true,
};
const COUNTS = { all: 2, low_stock: 1, hidden: 1 };
const PAGE = { items: [KETTLE, TIFFIN], total: 2, counts: COUNTS, next_offset: null };

const SALES = Array.from({ length: 30 }, (_, i) => ({
  day: new Date(Date.UTC(2026, 10, 9 + i)).toISOString().slice(0, 10),
  orders: i === 29 ? 1 : 0,
  gross_paisa: i === 29 ? 210000 : 0,
}));
const DASHBOARD = {
  orders: {
    to_ship: 2,
    failed_delivery: 0,
    on_the_way: 1,
    awaiting_payment: 0,
    returns_and_disputes: 1,
    completed: 4,
    cancelled_or_refunded: 0,
  },
  sales_days: 30,
  sales: SALES,
  sales_orders: 1,
  sales_gross_paisa: 210000,
  top_products: [
    { product_slug: "kettle", name_en: "Electric Kettle", units: 1, gross_paisa: 200000 },
  ],
  listings: COUNTS,
  low_stock: [TIFFIN],
  restock_alerts: 0,
  record: { orders: 0, good: 0, late: 0, cancelled: 0, returned: 0, poorly_rated: 0 },
  record_from: 10,
};
const CATEGORIES = [
  {
    id: "c1",
    slug: "home",
    name_en: "Home & Living",
    name_ne: null,
    children: [{ id: "c2", slug: "home-kitchen", name_en: "Kitchen", name_ne: null, children: [] }],
  },
];

function signedIn(user: object = SELLER) {
  document.cookie = "tcn_csrf=csrf-token-123; path=/";
  return {
    "GET /api/v1/auth/me": () => json(user),
    // Every seller page reads the dashboard for the restock count on its tab.
    "GET /api/v1/seller/dashboard": () => json(DASHBOARD),
    // The returns page also lists disputes: none, unless a test says otherwise.
    "GET /api/v1/seller/disputes": () => json(issues()),
  };
}

/** One page of returns or disputes. */
function issues(items: object[] = [], total = items.length, next_offset: number | null = null) {
  return { items, total, next_offset };
}

describe("seller overview", () => {
  it("collapses empty queues and updates only the selected quantity", async () => {
    const user = userEvent.setup();
    const { requests } = mockApi({
      ...signedIn(),
      "GET /api/v1/seller/dashboard": () =>
        json({
          ...DASHBOARD,
          orders: { ...DASHBOARD.orders, to_ship: 0, returns_and_disputes: 0, on_the_way: 0 },
        }),
      "PATCH /api/v1/seller/offers/of2": () => json({ ...TIFFIN, stock: 17 }),
    });
    renderApp("/seller");
    expect(await screen.findByText("No orders need action.")).toBeVisible();
    expect(screen.queryByText("Orders to ship")).toBeNull();
    await user.click(screen.getByRole("button", { name: /^Tiffin box/ }));
    const input = screen.getByLabelText("Stock");
    await user.clear(input);
    await user.type(input, "-1");
    await user.click(screen.getByRole("button", { name: "Save stock" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Enter a whole number");
    await user.clear(input);
    await user.type(input, "17");
    await user.click(screen.getByRole("button", { name: "Save stock" }));
    expect(await screen.findByText("Stock updated for Tiffin box.")).toBeVisible();
    const writes = requests.filter((r) => r.method === "PATCH");
    expect(writes).toHaveLength(1);
    expect(await writes[0]!.json()).toEqual({ stock: 17 });
  });
  it("keeps a new listing draft while finding a catalogue match", async () => {
    mockApi({
      ...signedIn(),
      "GET /api/v1/products": () =>
        json({ items: [{ slug: "tea", name_en: "Tea" }], next_cursor: null }),
    });
    const user = userEvent.setup();
    renderApp("/seller/products/new");
    await user.type(await screen.findByLabelText("Name in English"), "Tea");
    await user.click(screen.getByRole("button", { name: "Find an existing product" }));
    await user.type(screen.getByRole("searchbox"), "Tea{Enter}");
    expect(await screen.findByRole("link", { name: /Tea/ })).toHaveAttribute(
      "href",
      "/seller/products/sell/tea",
    );
    await user.click(screen.getByRole("button", { name: "Create a product" }));
    expect(screen.getByLabelText("Name in English")).toHaveValue("Tea");
  });
  it("opens on what needs doing, 30 days of sales, best sellers and low stock", async () => {
    mockApi({ ...signedIn(), "GET /api/v1/seller/dashboard": () => json(DASHBOARD) });

    renderApp("/seller");

    expect(await screen.findByRole("heading", { level: 1, name: "Patan Mart" })).toBeVisible();
    const needs = await screen.findByRole("region", { name: "Order queue" });
    expect(screen.getByRole("link", { name: "Hidden 1" })).toHaveAttribute(
      "href",
      "/seller/products?view=hidden",
    );
    expect(screen.getByRole("link", { name: "Low stock 1" })).toHaveAttribute(
      "href",
      "/seller/products?view=low_stock",
    );
    expect(within(needs).getByRole("link", { name: /Orders to ship/ })).toHaveAttribute(
      "href",
      "/seller/orders?view=to_ship",
    );
    expect(within(needs).getByText("Orders to ship").nextSibling).toHaveTextContent("2");
    expect(within(needs).getByText("Returns and disputes").nextSibling).toHaveTextContent("1");
    expect(within(needs).queryByText(/Failed deliveries/)).not.toBeInTheDocument();
    const sales = screen.getByRole("region", { name: "Sales in the last 30 days" });
    expect(within(sales).getByText("Rs. 2,100 from 1 delivered order")).toBeInTheDocument();
    expect(within(sales).getByRole("table", { name: "Sales by day" })).toBeInTheDocument();
    const best = screen.getByRole("region", { name: "Best sellers" });
    expect(within(best).getByRole("link", { name: "Electric Kettle" })).toHaveAttribute(
      "href",
      "/products/kettle",
    );
    const low = screen.getByRole("region", { name: "Low on stock" });
    expect(within(low).getByText("Only 3 left")).toBeInTheDocument();
    expect(within(low).getByRole("link", { name: "Update stock" })).toHaveAttribute(
      "href",
      "/seller/products?view=low_stock",
    );
    const tabs = screen.getByRole("navigation", { name: "Seller panel" });
    expect(within(tabs).getByRole("link", { name: "Overview" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "Cartmandu My shop" })).toHaveAttribute(
      "href",
      "/seller",
    );
  });

  it("puts the order queue before the figures on a phone", async () => {
    const queueComesFirst = () =>
      !!(
        screen
          .getByRole("region", { name: "Order queue" })
          .compareDocumentPosition(screen.getByRole("link", { name: "Low stock 1" })) &
        Node.DOCUMENT_POSITION_FOLLOWING
      );
    mockApi(signedIn());
    const { unmount } = renderApp("/seller");
    await screen.findByRole("region", { name: "Order queue" });
    expect(queueComesFirst()).toBe(false);
    unmount();

    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(width < 64rem)",
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    renderApp("/seller");
    await screen.findByRole("region", { name: "Order queue" });
    expect(queueComesFirst()).toBe(true);
    vi.unstubAllGlobals();
  });

  it("tells a seller waiting for verification what they can do", async () => {
    mockApi({ ...signedIn(PENDING), "GET /api/v1/categories": () => json(CATEGORIES) });

    renderApp("/seller/products/new");

    expect(
      await screen.findByText(/Your business is waiting for verification\./),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Put on sale" })).toBeDisabled();
  });
});

describe("seller products", () => {
  it("searches and filters listings through the API", async () => {
    const { requests } = mockApi({
      ...signedIn(),
      "GET /api/v1/seller/products": () => json(PAGE),
    });
    const user = userEvent.setup();

    renderApp("/seller/products");
    expect(await screen.findByRole("heading", { name: "Electric Kettle" })).toBeInTheDocument();
    expect(screen.getByText("Hidden from buyers")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Low stock 1" }));
    await user.type(screen.getByRole("searchbox", { name: "Search your products" }), "kettle");
    await user.click(screen.getByRole("button", { name: "Search" }));

    await waitFor(() => {
      const last = new URL(requests.filter((r) => r.url.includes("/seller/products")).at(-1)!.url);
      expect(last.searchParams.get("view")).toBe("low_stock");
      expect(last.searchParams.get("q")).toBe("kettle");
    });
    expect(screen.getByRole("button", { name: "Low stock 1" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("edits a listing in place, checks the MRP and sends only what changed", async () => {
    let current = KETTLE;
    const { requests } = mockApi({
      ...signedIn(),
      "GET /api/v1/seller/products": () => json({ ...PAGE, items: [current, TIFFIN] }),
      "PATCH /api/v1/seller/offers/of1": () => {
        current = { ...KETTLE, price_paisa: 180000 };
        return json(current);
      },
    });
    const user = userEvent.setup();

    renderApp("/seller/products");
    await user.click(await screen.findByRole("button", { name: "Edit Electric Kettle" }));
    const price = screen.getByLabelText("Price (Rs)");
    expect(price).toHaveValue("2000");
    expect(screen.getByText("MRP Rs. 2,500: the price cannot be higher.")).toBeInTheDocument();
    await user.clear(price);
    await user.type(price, "2600");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText("The price cannot be higher than the MRP.")).toBeInTheDocument();
    await user.clear(price);
    await user.type(price, "1,800");
    await user.click(screen.getByRole("button", { name: "Save" }));

    const row = screen.getByRole("heading", { name: "Electric Kettle" }).closest("li")!;
    expect(await within(row).findByText("Saved.")).toHaveAttribute("role", "status");
    const patches = requests.filter((r) => r.method === "PATCH");
    expect(patches).toHaveLength(1);
    expect(await patches[0]!.json()).toEqual({ price_paisa: 180000 });
    expect(patches[0]!.headers.get("X-CSRF-Token")).toBe("csrf-token-123");
    expect(await screen.findByText("Rs. 1,800")).toBeInTheDocument();
  });

  it("lists a new product and returns to the products page", async () => {
    const { requests } = mockApi({
      ...signedIn(),
      "GET /api/v1/categories": () => json(CATEGORIES),
      "GET /api/v1/seller/products": () => json(PAGE),
      "POST /api/v1/seller/products": () => json({ ...KETTLE, name_en: "Lokta notebook" }, 201),
    });
    const user = userEvent.setup();

    renderApp("/seller/products/new");
    await user.click(await screen.findByRole("button", { name: "Put on sale" }));
    expect(screen.getByText("Enter a name of at least 2 characters.")).toBeInTheDocument();
    expect(screen.getByText("Choose a category.")).toBeInTheDocument();
    expect(screen.getByText(/^Enter a price from Rs 0.01 to Rs 10,00,000/)).toBeInTheDocument();
    await user.type(screen.getByLabelText("Name in English"), "Lokta notebook");
    await user.selectOptions(screen.getByLabelText("Category"), "Kitchen");
    await user.type(screen.getByLabelText("Price (Rs)"), "450");
    await user.type(screen.getByLabelText("Stock"), "12");
    await user.click(screen.getByRole("button", { name: "Put on sale" }));

    expect(await screen.findByText("Lokta notebook is on sale now.")).toBeInTheDocument();
    const post = requests.find((r) => r.method === "POST" && r.url.endsWith("/seller/products"))!;
    expect(await post.json()).toEqual({
      name_en: "Lokta notebook",
      name_ne: null,
      brand: null,
      description: null,
      category: "home-kitchen",
      sku: null,
      mrp_paisa: null,
      price_paisa: 45000,
      stock: 12,
      delivery_fee_paisa: 0,
      delivery_days_min: 2,
      delivery_days_max: 4,
      cod_available: true,
      photo_ids: [],
    });
  });
});

describe("new product errors", () => {
  it("shows a taken SKU next to the SKU field", async () => {
    mockApi({
      ...signedIn(),
      "GET /api/v1/categories": () => json(CATEGORIES),
      "POST /api/v1/seller/products": () => problem(409, "sku_taken"),
    });
    const user = userEvent.setup();

    renderApp("/seller/products/new");
    await user.type(await screen.findByLabelText("Name in English"), "Lokta notebook");
    await user.selectOptions(screen.getByLabelText("Category"), "Kitchen");
    await user.type(screen.getByLabelText("SKU (optional)"), "K-1");
    await user.type(screen.getByLabelText("Price (Rs)"), "450");
    await user.type(screen.getByLabelText("Stock"), "12");
    await user.click(screen.getByRole("button", { name: "Put on sale" }));

    const sku = screen.getByLabelText("SKU (optional)");
    await waitFor(() => expect(sku).toHaveAttribute("aria-invalid", "true"));
    expect(sku).toHaveAccessibleDescription(/Another product already uses this SKU/);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("seller CSV import", () => {
  const REPORT = {
    applied: false,
    created: 0,
    sizes: 0,
    added: 0,
    updated: 1,
    unchanged: 1,
    rows: [
      { line: 2, sku: "K-1", action: "update", fields: ["price", "stock"] },
      { line: 3, sku: "T-1", action: "unchanged", fields: [] },
    ],
    problems: [],
  };

  it("checks the file first, explains problems in words, then saves on request", async () => {
    const { requests } = mockApi({
      ...signedIn(),
      "GET /api/v1/categories": () => json(CATEGORIES),
      "POST /api/v1/seller/products/import": async (request) => {
        const body = await request.text();
        if (body.includes("abc")) {
          return json({
            ...REPORT,
            updated: 0,
            unchanged: 0,
            rows: [],
            problems: [
              { line: 0, column: null, code: "too_many_rows" },
              { line: 2, column: "price_npr", code: "bad_money" },
            ],
          });
        }
        const apply = new URL(request.url).searchParams.get("dry_run") === "false";
        return json({ ...REPORT, applied: apply });
      },
    });
    const user = userEvent.setup();

    renderApp("/seller/products/import");
    const input = await screen.findByLabelText("CSV file");
    await user.upload(input, new File(["sku,price_npr,stock\r\nK-1,abc,8\r\n"], "bad.csv"));

    expect(
      await screen.findByText("2 problems in bad.csv. Nothing was saved."),
    ).toBeInTheDocument();
    const problems = screen.getByRole("table");
    expect(within(problems).getByText("Whole file")).toBeInTheDocument();
    expect(
      within(problems).getByText("Not an amount in rupees, like 1250 or 1250.50."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Save/ })).not.toBeInTheDocument();

    await user.upload(input, new File(["sku,price_npr,stock\r\nK-1,1950,9\r\n"], "good.csv"));
    expect(await screen.findByText("1 update · 1 unchanged")).toBeInTheDocument();
    expect(screen.getByText("Update: price, stock")).toBeInTheDocument();
    expect(screen.queryByText("T-1")).not.toBeInTheDocument(); // unchanged rows only counted
    await user.click(screen.getByRole("button", { name: "Save 1 change" }));

    expect(await screen.findByText("Your listings now match good.csv.")).toBeInTheDocument();
    const imports = requests.filter((r) => r.url.includes("/import"));
    expect(imports.map((r) => new URL(r.url).searchParams.get("dry_run"))).toEqual([
      "true",
      "true",
      "false",
    ]);
    expect(imports[2]!.headers.get("Content-Type")).toBe("text/csv");
    expect(await imports[2]!.text()).toBe("sku,price_npr,stock\r\nK-1,1950,9\r\n");
  });

  it("names a new children's size in Nepali in the Nepali panel", async () => {
    mockApi({
      ...signedIn(),
      "POST /api/v1/seller/products/import": () =>
        json({
          ...REPORT,
          sizes: 1,
          rows: [{ line: 2, sku: "F-1", action: "size", size: "1-2 years", fields: [] }],
        }),
    });
    await i18n.changeLanguage("ne");
    try {
      renderApp("/seller/products/import");
      await userEvent.upload(
        await screen.findByLabelText(/^CSV \S+$/),
        new File(["x"], "frocks.csv"),
      );
      expect(await screen.findByRole("row", { name: /F-1 .* · १–२ वर्ष$/ })).toBeVisible();
    } finally {
      await i18n.changeLanguage("en");
    }
  });

  it("shows the sizes a file adds, and counts them apart from new products", async () => {
    mockApi({
      ...signedIn(),
      "POST /api/v1/seller/products/import": () =>
        json({
          ...REPORT,
          created: 1,
          sizes: 2,
          updated: 0,
          unchanged: 0,
          rows: [
            { line: 2, sku: "TB-41", action: "create", size: "EU 41", fields: [] },
            { line: 3, sku: "TB-42", action: "size", size: "EU 42", fields: [] },
            { line: 4, sku: "TB-43", action: "size", size: "EU 43", fields: [] },
          ],
        }),
    });
    const user = userEvent.setup();

    renderApp("/seller/products/import");
    await user.upload(await screen.findByLabelText("CSV file"), new File(["x"], "boots.csv"));

    expect(await screen.findByText("1 new product · 2 new sizes")).toBeInTheDocument();
    const rows = within(screen.getByRole("table"));
    expect(rows.getByRole("row", { name: "2 TB-41 New product · EU 41" })).toBeInTheDocument();
    expect(rows.getByRole("row", { name: "3 TB-42 New size · EU 42" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save 3 changes" })).toBeEnabled();
  });

  it("says which product details a CSV leaves alone, and when saving finds the shop changed", async () => {
    mockApi({
      ...signedIn(),
      "POST /api/v1/seller/products/import": (request) =>
        new URL(request.url).searchParams.get("dry_run") === "false"
          ? problem(409, "sku_taken")
          : json({
              ...REPORT,
              rows: [
                { line: 2, sku: "K-1", action: "update", fields: ["price"], ignored: ["mrp_npr"] },
              ],
            }),
    });
    const user = userEvent.setup();

    renderApp("/seller/products/import");
    await user.upload(await screen.findByLabelText("CSV file"), new File(["x"], "edit.csv"));
    expect(
      await screen.findByText(/so these were left out: line 2 \(mrp_npr\)\./),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save 1 change" }));

    expect(
      await screen.findByText(/Something in the shop changed while saving, so nothing was saved\./),
    ).toBeInTheDocument();
  });

  it("downloads the listings as a CSV file", async () => {
    mockApi({
      ...signedIn(),
      "GET /api/v1/seller/products/export": () =>
        new Response("sku,name_en\r\nK-1,Electric Kettle\r\n", {
          headers: { "Content-Type": "text/csv; charset=utf-8" },
        }),
    });
    const created = vi.fn<(blob: Blob) => string>(() => "blob:listings");
    Object.assign(URL, { createObjectURL: created, revokeObjectURL: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const user = userEvent.setup();

    renderApp("/seller/products/import");
    await user.click(await screen.findByRole("button", { name: "Download CSV" }));

    await waitFor(() => expect(click).toHaveBeenCalledOnce());
    expect(click.mock.contexts[0]).toHaveProperty("download", "cartmandu-listings.csv");
    expect(await created.mock.calls[0]![0].text()).toContain("K-1,Electric Kettle");
  });
});

describe("seller payouts", () => {
  it("shows released money, money held until delivery and the history", async () => {
    mockApi({
      ...signedIn(),
      "GET /api/v1/seller/payouts": () =>
        json({
          balance_paisa: 0,
          ready_paisa: 0,
          on_hold_paisa: 0,
          holds: [],
          released_paisa: 199500,
          clawed_back_paisa: 199500,
          commission_paisa: 0,
          commission_bps: 500,
          held_paisa: 210000,
          entries: [
            {
              at: "2026-12-08T09:00:00Z",
              order_id: "o1",
              order_number: "CM-001001-1",
              kind: "refunded_after_completion",
              gross_paisa: -210000,
              commission_paisa: -10500,
              net_paisa: -199500,
              on_hold: null,
              free_on: null,
            },
            {
              at: "2026-12-07T09:00:00Z",
              order_id: "o1",
              order_number: "CM-001001-1",
              kind: "released",
              gross_paisa: 210000,
              commission_paisa: 10500,
              net_paisa: 199500,
              on_hold: null,
              free_on: null,
            },
          ],
          total: 2,
          next_offset: null,
        }),
    });

    renderApp("/seller/payouts");

    expect(await screen.findByText("Ready to pay out")).toBeInTheDocument();
    expect(screen.getByText("Held until delivery").nextSibling).toHaveTextContent("Rs. 2,100");
    expect(screen.getByText("Taken back for returns").nextSibling).toHaveTextContent("−Rs. 1,995");
    expect(screen.getByText(/commission of 5% is already taken off: Rs. 0 so far/)).toBeVisible();
    expect(screen.getByText(/Transfers to a bank account are not part of this demo/)).toBeVisible();
    const history = screen.getByRole("region", { name: "History" });
    const rows = within(history).getAllByRole("listitem");
    expect(rows[0]).toHaveTextContent("Taken back: return refunded");
    expect(rows[0]).toHaveTextContent("−Rs. 1,995");
    expect(rows[1]).toHaveTextContent("Released");
    expect(rows[1]).toHaveTextContent("Order Rs. 2,100 · commission Rs. 105");
  });
});

const RESTOCK_ITEM = {
  offer_id: "of1",
  product_slug: "kettle",
  name_en: "Electric Kettle",
  name_ne: null,
  variant_attributes: {},
  image: null,
  stock: 3,
  sold_last_7_days: 9,
  forecast_units: 18.4,
  days_of_cover: 2.3,
  restock_needed: true,
  suggested_quantity: 21,
  computed_at: "2026-12-09T00:15:00Z",
  stale: false,
};
const RESTOCK = {
  items: [
    RESTOCK_ITEM,
    {
      ...RESTOCK_ITEM,
      offer_id: "of2",
      product_slug: "tiffin",
      name_en: "Tiffin box",
      stock: 40,
      sold_last_7_days: 2,
      forecast_units: 4.2,
      days_of_cover: 133.3,
      restock_needed: false,
      suggested_quantity: 0,
      stale: true,
    },
    {
      ...RESTOCK_ITEM,
      offer_id: "of3",
      product_slug: "mug",
      name_en: "Clay mug",
      stock: 5,
      sold_last_7_days: 0,
      forecast_units: null,
      days_of_cover: null,
      restock_needed: false,
      suggested_quantity: 0,
      computed_at: null,
    },
  ],
  alerts: 1,
  horizon_days: 14,
  lead_time_days: 7,
  last_run: "2026-12-09T00:15:00Z",
  model_version: "forecast-1.0.0-test",
};

describe("seller work counts and drafts", () => {
  it("counts what waits in the menu", async () => {
    mockApi({
      ...signedIn(),
      "GET /api/v1/seller/dashboard": () =>
        json({
          ...DASHBOARD,
          orders: { ...DASHBOARD.orders, failed_delivery: 1 },
          returns_waiting: 1,
          unanswered_questions: 4,
        }),
    });
    renderApp("/seller");
    const menu = await screen.findByRole("navigation", { name: "Seller panel" });
    expect(await within(menu).findByRole("link", { name: "Orders 3 to ship" })).toBeVisible();
    expect(within(menu).getByRole("link", { name: "Returns 1 to decide" })).toBeVisible();
    expect(within(menu).getByRole("link", { name: "Questions 4 to answer" })).toBeVisible();
  });

  it("brings back a half-written product after leaving, until the seller starts again", async () => {
    mockApi({ ...signedIn(), "GET /api/v1/categories": () => json(CATEGORIES) });
    const user = userEvent.setup();
    const first = renderApp("/seller/products/new");
    await user.type(await screen.findByLabelText("Name in English"), "Brass lamp");
    first.unmount();

    renderApp("/seller/products/new");
    expect(await screen.findByLabelText("Name in English")).toHaveValue("Brass lamp");
    await user.click(screen.getByRole("button", { name: "Start again" }));
    expect(screen.getByLabelText("Name in English")).toHaveValue("");
    expect(sessionStorage.length).toBe(0);
  });
});

describe("restock", () => {
  it("puts listings to restock first, with how many to order", async () => {
    mockApi({
      ...signedIn(),
      "GET /api/v1/seller/dashboard": () => json({ ...DASHBOARD, restock_alerts: 1 }),
      "GET /api/v1/seller/restock": () => json(RESTOCK),
    });

    renderApp("/seller/restock");

    expect(await screen.findByRole("heading", { level: 1, name: "Restock" })).toBeVisible();
    expect(await screen.findByText("Order about 21")).toBeVisible();
    expect(screen.queryByRole("link", { name: "Tiffin box" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Show the other 2 listings" }));
    const [kettle, tiffin, mug] = screen
      .getAllByRole("listitem")
      .filter((li) => within(li).queryByRole("link", { name: /Kettle|Tiffin|mug/ }));
    expect(kettle).toHaveTextContent(
      "3 in stock · 9 sold in the last 7 days · about 18 in the next 14 days · lasts about 2 days",
    );
    expect(tiffin).toHaveTextContent(/from an earlier run/);
    expect(within(tiffin!).queryByText(/Order about/)).toBeNull();
    expect(mug).toHaveTextContent("No forecast yet: showing last week's sales.");
    expect(screen.getByText(/Forecast made/)).toBeVisible();
    const tabs = screen.getByRole("navigation", { name: "Seller panel" });
    expect(within(tabs).getByRole("link", { name: "Restock 1 to restock" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("always shows a listing that is out of stock, even without a forecast", async () => {
    const mug = RESTOCK.items[2]!;
    mockApi({
      ...signedIn(),
      "GET /api/v1/seller/restock": () =>
        json({ ...RESTOCK, items: [RESTOCK.items[1], { ...mug, stock: 0 }], alerts: 0 }),
    });
    const user = userEvent.setup();
    renderApp("/seller/restock");

    const row = (await screen.findByRole("link", { name: "Clay mug" })).closest("li")!;
    expect(row).toHaveTextContent("Out of stock");
    const others = screen.getByRole("button", { name: "Show the other listing" });
    await user.click(others);
    expect(screen.getByRole("link", { name: "Tiffin box" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Hide these listings" }));
    expect(screen.queryByRole("link", { name: "Tiffin box" })).toBeNull();
  });

  it("points to the restock page from the overview", async () => {
    mockApi({
      ...signedIn(),
      "GET /api/v1/seller/dashboard": () => json({ ...DASHBOARD, restock_alerts: 2 }),
    });

    renderApp("/seller");

    expect(
      await screen.findByRole("link", { name: "2 listings to restock, from the demand forecast" }),
    ).toHaveAttribute("href", "/seller/restock");
  });
});

const RETURN_REQUEST = {
  id: "r1",
  number: "CM-001050-1",
  placed_at: "2026-12-01T05:00:00Z",
  status: "RETURN_REQUESTED",
  payment_method: "cod",
  total_paisa: 210000,
  deliver_to_district: "Lalitpur",
  items: [
    {
      id: "oi1",
      product_slug: "kettle",
      name_en: "Electric Kettle",
      name_ne: null,
      image: null,
      variant_attributes: {},
      unit_price_paisa: 200000,
      quantity: 1,
      line_total_paisa: 200000,
    },
  ],
  can_ship: false,
  delivery_attempts: 1,
  requested_at: "2026-12-09T05:00:00Z",
  issue: {
    kind: "return",
    reason: "damaged",
    details: "Cracked lid",
    created_at: "2026-12-09T05:00:00Z",
  },
};

describe("seller returns", () => {
  it("lists return requests and refunds once the item is back", async () => {
    let waiting = [RETURN_REQUEST];
    const { requests } = mockApi({
      ...signedIn(),
      "GET /api/v1/seller/returns": () => json(issues(waiting)),
      "POST /api/v1/seller/returns/r1/decision": () => {
        waiting = [];
        return json({ ...RETURN_REQUEST, status: "REFUNDED" });
      },
    });
    const user = userEvent.setup();

    renderApp("/seller/returns");
    expect(await screen.findByText("Cracked lid")).toBeVisible();
    expect(screen.getByText("It arrived damaged")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Item received, refund" }));
    expect(screen.getByText(/Do this only when the item is back with you/)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Yes, refund" }));

    expect(await screen.findByText("No return requests right now.")).toBeVisible();
    const post = requests.find((r) => r.url.endsWith("/decision"))!;
    expect(await post.json()).toEqual({ decision: "refund", note: null });
    expect(post.headers.get("Idempotency-Key")).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("shows a dispute Cartmandu is deciding", async () => {
    mockApi({
      ...signedIn(),
      "GET /api/v1/seller/returns": () => json(issues()),
      "GET /api/v1/seller/disputes": () =>
        json(
          issues([
            {
              ...RETURN_REQUEST,
              status: "DISPUTED",
              issue: { ...RETURN_REQUEST.issue, reason: "missing_items", details: "No charger" },
            },
          ]),
        ),
    });
    renderApp("/seller/returns");

    const section = await screen.findByRole("region", { name: "Cartmandu is deciding" });
    expect(section).toHaveTextContent("Items missing");
    expect(section).toHaveTextContent("No charger");
  });

  it("shows the rest of a long list on request, returns and disputes apart", async () => {
    const page = (kind: string) => (request: Request) => {
      const offset = Number(new URL(request.url).searchParams.get("offset"));
      const number = `${kind}-${offset + 1}`;
      return json(issues([{ ...RETURN_REQUEST, id: number, number }], 2, offset ? null : 1));
    };
    const { requests } = mockApi({
      ...signedIn(),
      "GET /api/v1/seller/returns": page("R"),
      "GET /api/v1/seller/disputes": page("D"),
    });
    const user = userEvent.setup();

    renderApp("/seller/returns");
    const waiting = await screen.findByRole("region", { name: "Waiting for you" });
    const disputes = await screen.findByRole("region", { name: "Cartmandu is deciding" });
    await user.click(within(waiting).getByRole("button", { name: "Show more" }));

    expect(await within(waiting).findByText("Order R-2")).toBeVisible();
    expect(within(waiting).getByText("Order R-1")).toBeVisible();
    expect(within(waiting).queryByRole("button", { name: "Show more" })).toBeNull();
    expect(requests.filter((r) => r.url.includes("/seller/disputes"))).toHaveLength(1);

    await user.click(within(disputes).getByRole("button", { name: "Show more" }));
    expect(await within(disputes).findByText("Order D-2")).toBeVisible();
  });

  it("still lists the returns when the disputes cannot be read", async () => {
    mockApi({
      ...signedIn(),
      "GET /api/v1/seller/returns": () => json(issues([RETURN_REQUEST])),
      "GET /api/v1/seller/disputes": () => problem(500, "internal_error"),
    });

    renderApp("/seller/returns");

    expect(await screen.findByText("Cracked lid")).toBeVisible();
    expect(await screen.findByRole("alert")).toBeVisible();
  });

  it("asks for a note before rejecting", async () => {
    const { requests } = mockApi({
      ...signedIn(),
      "GET /api/v1/seller/returns": () => json(issues([RETURN_REQUEST])),
      "POST /api/v1/seller/returns/r1/decision": () =>
        json({ ...RETURN_REQUEST, status: "COMPLETED" }),
    });
    const user = userEvent.setup();

    renderApp("/seller/returns");
    await user.click(await screen.findByRole("button", { name: "Reject" }));
    await user.click(screen.getByRole("button", { name: "Reject return" }));
    expect(requests.some((r) => r.url.endsWith("/decision"))).toBe(false);

    await user.type(screen.getByLabelText("Reason (the buyer sees this)"), "Lid was fine");
    await user.click(screen.getByRole("button", { name: "Reject return" }));
    await waitFor(() => expect(requests.some((r) => r.url.endsWith("/decision"))).toBe(true));
    const post = requests.find((r) => r.url.endsWith("/decision"))!;
    expect(await post.json()).toEqual({ decision: "reject", note: "Lid was fine" });
  });

  it("has a Returns tab in the seller panel", async () => {
    mockApi({ ...signedIn(), "GET /api/v1/seller/returns": () => json(issues()) });

    renderApp("/seller/returns");
    expect(await screen.findByRole("link", { name: "Returns" })).toHaveAttribute(
      "href",
      "/seller/returns",
    );
  });
});

describe("listing photos", () => {
  const MEDIA = {
    id: "m1",
    url: "/api/v1/media/m1/1200.webp",
    thumb: "/api/v1/media/m1/640.webp",
    width: 1200,
    height: 900,
  };

  it("uploads a photo and sends it with the new listing", async () => {
    const { requests } = mockApi({
      ...signedIn(),
      "GET /api/v1/categories": () => json(CATEGORIES),
      "GET /api/v1/seller/products": () => json(PAGE),
      "POST /api/v1/media": () => json(MEDIA, 201),
      "POST /api/v1/seller/products": () => json({ ...KETTLE, name_en: "Lokta notebook" }, 201),
    });
    const user = userEvent.setup();

    renderApp("/seller/products/new");
    const file = new File([new Uint8Array([137, 80, 78, 71])], "notebook.png", {
      type: "image/png",
    });
    await user.upload(await screen.findByLabelText("Add photos"), file);
    expect(await screen.findByRole("img", { name: "Photo 1" })).toHaveAttribute("src", MEDIA.thumb);
    expect(screen.getByText("Main photo")).toBeVisible();
    const sent = requests.find((r) => r.url.includes("/api/v1/media"))!;
    expect(sent.url).toContain("purpose=product");
    expect(sent.headers.get("Content-Type")).toBe("image/png");

    await user.type(screen.getByLabelText("Name in English"), "Lokta notebook");
    await user.selectOptions(screen.getByLabelText("Category"), "Kitchen");
    await user.type(screen.getByLabelText("Price (Rs)"), "450");
    await user.type(screen.getByLabelText("Stock"), "12");
    await user.click(screen.getByRole("button", { name: "Put on sale" }));

    await screen.findByText("Lokta notebook is on sale now.");
    const post = requests.find((r) => r.method === "POST" && r.url.endsWith("/seller/products"))!;
    expect((await post.json()).photo_ids).toEqual(["m1"]);
  });

  it("does not put a product on sale without the photo that is on its way", async () => {
    let arrive: () => void = () => undefined;
    mockApi({
      ...signedIn(),
      "GET /api/v1/categories": () => json(CATEGORIES),
      "POST /api/v1/media": () => new Promise((done) => (arrive = () => done(json(MEDIA, 201)))),
    });
    renderApp("/seller/products/new");
    const file = new File([new Uint8Array(4)], "notebook.png", { type: "image/png" });

    await userEvent.upload(await screen.findByLabelText("Add photos"), file);

    expect(await screen.findByText("Uploading…")).toBeVisible();
    expect(screen.getByRole("button", { name: "Put on sale" })).toBeDisabled();
    await waitFor(() => {
      arrive();
      expect(screen.getByRole("img", { name: "Photo 1" })).toBeVisible();
    });
    expect(screen.getByRole("button", { name: "Put on sale" })).toBeEnabled();
  });

  it("refuses a file that is not a photo before uploading it", async () => {
    const { requests } = mockApi({
      ...signedIn(),
      "GET /api/v1/categories": () => json(CATEGORIES),
    });
    const user = userEvent.setup({ applyAccept: false });

    renderApp("/seller/products/new");
    const file = new File(["<svg/>"], "logo.svg", { type: "image/svg+xml" });
    await user.upload(await screen.findByLabelText("Add photos"), file);

    expect(await screen.findByText("Choose a JPEG, PNG or WebP photo.")).toBeVisible();
    expect(requests.some((r) => r.url.includes("/api/v1/media"))).toBe(false);
  });

  it("reorders and removes photos of a product the seller added", async () => {
    const photo = (id: string) => ({
      url: `/api/v1/media/${id}/1200.webp`,
      thumb: `/api/v1/media/${id}/640.webp`,
      alt: "Kettle",
      source: "upload",
      media_id: id,
    });
    const own = {
      ...KETTLE,
      can_edit_photos: true,
      photos: [photo("m1"), photo("m2"), photo("m3")],
    };
    const { requests } = mockApi({
      ...signedIn(),
      "GET /api/v1/seller/products": () => json({ ...PAGE, items: [own] }),
      "PUT /api/v1/seller/offers/of1/photos": () => json(own),
    });
    const user = userEvent.setup();

    renderApp("/seller/products");
    await user.click(await screen.findByRole("button", { name: /^Photos/ }));
    await user.click(screen.getByRole("button", { name: "Make photo 3 the main one" }));
    await user.click(screen.getByRole("button", { name: "Remove photo 3" }));
    await user.click(screen.getByRole("button", { name: "Save photos" }));

    await waitFor(() => expect(requests.some((r) => r.method === "PUT")).toBe(true));
    const put = requests.find((r) => r.method === "PUT")!;
    expect(await put.json()).toEqual({ photo_ids: ["m3", "m1"] });
  });

  it("offers no photo editing for catalogue products", async () => {
    mockApi({ ...signedIn(), "GET /api/v1/seller/products": () => json(PAGE) });

    renderApp("/seller/products");
    await screen.findAllByRole("button", { name: /^Edit/ });
    expect(screen.queryByRole("button", { name: /^Photos/ })).not.toBeInTheDocument();
  });
});
