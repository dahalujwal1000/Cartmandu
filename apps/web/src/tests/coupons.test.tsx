import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { json, mockApi, problem } from "./mockApi";
import { renderApp } from "./renderApp";

afterEach(() => {
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

const BUYER = {
  id: "u1",
  email: "sita@example.com",
  full_name: "Sita Buyer",
  role: "buyer",
  is_guest: false,
  seller_profile: null,
};

const ITEM = {
  id: "i1",
  offer_id: "o1",
  product_slug: "kettle",
  name_en: "Electric Kettle",
  name_ne: null,
  image: null,
  variant_attributes: {},
  unit_price_paisa: 200000,
  quantity: 1,
  line_total_paisa: 200000,
  max_quantity: 5,
  cod_available: true,
  delivery_days_min: 1,
  delivery_days_max: 2,
  issue: null,
};

const READY_CART = {
  groups: [
    {
      seller_id: "s1",
      seller_name: "Patan Mart",
      seller_verified: true,
      ships_from_district: "Kathmandu",
      items: [ITEM],
      subtotal_paisa: 200000,
      delivery_fee_paisa: 10000,
    },
  ],
  item_count: 1,
  subtotal_paisa: 200000,
  delivery_fee_paisa: 10000,
  total_paisa: 210000,
  can_checkout: true,
};

const SAVED = {
  id: "a1",
  recipient_name: "Sita Buyer",
  phone: "9800000001",
  province: "Bagmati",
  district: "Lalitpur",
  municipality: "Lalitpur Metropolitan City",
  ward: 3,
  tole: "Pulchowk",
  landmark: "Opposite the campus gate",
  lat: null,
  lng: null,
  is_default: true,
  quality_flags: [],
};

function quoteFor(address: Record<string, unknown>, cod = true) {
  return {
    address: { lat: null, lng: null, quality_flags: [], ...address },
    shipments: [
      {
        seller_id: "s1",
        seller_name: "Patan Mart",
        seller_verified: true,
        ships_from_district: "Kathmandu",
        items: [ITEM],
        subtotal_paisa: 200000,
        delivery_fee_paisa: 15000,
        zone: "city",
        days_min: 2,
        days_max: 3,
        earliest_date: "2026-12-09",
        latest_date: "2026-12-10",
        cod_available: cod,
      },
    ],
    subtotal_paisa: 200000,
    delivery_fee_paisa: 15000,
    total_paisa: 215000,
    payment_options: [
      cod
        ? { method: "cod", available: true, reason: null }
        : { method: "cod", available: false, reason: "cod_not_in_area" },
      { method: "esewa", available: false, reason: "coming_soon" },
      { method: "khalti", available: false, reason: "coming_soon" },
    ],
  };
}

function discounted(code: string) {
  const base = quoteFor(SAVED);
  return {
    ...base,
    shipments: base.shipments.map((s) => ({ ...s, discount_paisa: 20000 })),
    discount_paisa: 20000,
    total_paisa: 195000,
    coupon: { code, applied: true, reason: null, discount_paisa: 20000, min_order_paisa: null },
  };
}

function refused(code: string, reason: string, min: number | null = null) {
  return {
    ...quoteFor(SAVED),
    coupon: { code, applied: false, reason, discount_paisa: 0, min_order_paisa: min },
  };
}

async function quoteHandler(request: Request) {
  const body = (await request.json()) as { coupon_code?: string };
  if (!body.coupon_code) return json(quoteFor(SAVED));
  body.coupon_code = body.coupon_code.toUpperCase(); // as the API stores and compares it
  if (body.coupon_code === "DASHAIN10") return json(discounted("DASHAIN10"));
  if (body.coupon_code === "BIGSPEND") return json(refused("BIGSPEND", "min_order", 500000));
  return json(refused(body.coupon_code, "expired"));
}

function signedIn(extra: Record<string, (r: Request) => Response | Promise<Response>> = {}) {
  document.cookie = "tcn_csrf=csrf-token-123; path=/";
  return mockApi({
    "GET /api/v1/auth/me": () => json(BUYER),
    "GET /api/v1/cart": () => json(READY_CART),
    "GET /api/v1/addresses": () => json([SAVED]),
    "POST /api/v1/checkout/quote": quoteHandler,
    ...extra,
  });
}

async function toReview() {
  const user = userEvent.setup();
  renderApp("/checkout");
  const radio = await screen.findByRole("radio", { name: /Pulchowk/ });
  await waitFor(() => expect(radio).toBeChecked());
  await user.click(screen.getByRole("button", { name: "Continue" }));
  const review = await screen.findByRole("region", { name: "2. Review your order" });
  return { user, review };
}

describe("coupons at checkout", () => {
  it("blocks submission until the coupon quote settles", async () => {
    let release!: () => void;
    const hold = new Promise<void>((resolve) => {
      release = resolve;
    });
    signedIn({
      "POST /api/v1/checkout/quote": async (request) => {
        if ((await request.clone().json()).coupon_code) await hold;
        return quoteHandler(request);
      },
    });
    const { user, review } = await toReview();
    await user.type(within(review).getByLabelText("Coupon code"), "DASHAIN10");
    await user.click(within(review).getByRole("button", { name: "Apply" }));
    const place = within(review).getByRole("button", { name: "Place order" });
    try {
      expect(place).toBeDisabled();
    } finally {
      release();
    }
    await waitFor(() => expect(place).toBeEnabled());
  });

  it("applies a code, shows the saving and sends it with the order", async () => {
    const { requests } = signedIn({
      "POST /api/v1/checkout": () =>
        json(
          {
            checkout_id: "c1",
            number: "CM-001001",
            payment_method: "cod",
            total_paisa: 195000,
            deposit_paisa: 0,
            orders: [],
            payment: null,
          },
          201,
        ),
    });
    const { user, review } = await toReview();

    await user.type(within(review).getByLabelText("Coupon code"), "dashain10");
    await user.click(within(review).getByRole("button", { name: "Apply" }));

    expect(await within(review).findByText("DASHAIN10 applied. You save Rs. 200.")).toBeVisible();
    const row = within(review).getByText("Coupon DASHAIN10").closest("div")!;
    expect(row).toHaveTextContent("−Rs. 200");
    expect(within(review).getByText("Rs. 1,950")).toBeVisible();
    const sent = requests.filter((r) => r.url.endsWith("/checkout/quote")).at(-1)!;
    expect(await sent.json()).toEqual({ address_id: "a1", coupon_code: "dashain10" });

    await user.click(within(review).getByRole("button", { name: "Place order" }));
    await waitFor(() =>
      expect(requests.some((r) => r.url.endsWith("/api/v1/checkout"))).toBe(true),
    );
    const placed = requests.find((r) => r.url.endsWith("/api/v1/checkout"))!;
    expect(await placed.json()).toMatchObject({
      address_id: "a1",
      coupon_code: "dashain10",
      expected_total_paisa: 195000,
    });
  });

  it("explains a code that does not apply and never sends it", async () => {
    const { requests } = signedIn({
      "POST /api/v1/checkout": () =>
        json(
          {
            checkout_id: "c1",
            number: "CM-001001",
            payment_method: "cod",
            total_paisa: 215000,
            deposit_paisa: 0,
            orders: [],
            payment: null,
          },
          201,
        ),
    });
    const { user, review } = await toReview();

    await user.type(within(review).getByLabelText("Coupon code"), "BIGSPEND");
    await user.click(within(review).getByRole("button", { name: "Apply" }));

    expect(await within(review).findByRole("alert")).toHaveTextContent(
      "This code needs items worth at least Rs. 5,000.",
    );
    expect(within(review).getByLabelText("Coupon code")).toHaveAttribute("aria-invalid", "true");
    expect(within(review).queryByText(/Coupon BIGSPEND/)).toBeNull();

    await user.click(within(review).getByRole("button", { name: "Place order" }));
    await waitFor(() =>
      expect(requests.some((r) => r.url.endsWith("/api/v1/checkout"))).toBe(true),
    );
    const placed = await requests.find((r) => r.url.endsWith("/api/v1/checkout"))!.json();
    expect(placed.coupon_code).toBeUndefined();
    expect(placed.expected_total_paisa).toBe(215000);
  });

  it("removes an applied code", async () => {
    signedIn();
    const { user, review } = await toReview();
    await user.type(within(review).getByLabelText("Coupon code"), "DASHAIN10");
    await user.click(within(review).getByRole("button", { name: "Apply" }));
    await within(review).findByText(/DASHAIN10 applied/);

    await user.click(within(review).getByRole("button", { name: "Remove" }));

    expect(within(review).getByLabelText("Coupon code")).toHaveValue("");
    expect(within(review).queryByText("Coupon DASHAIN10")).toBeNull();
  });

  it("offers to look again when the coupon ran out before the order was placed", async () => {
    signedIn({ "POST /api/v1/checkout": () => problem(409, "coupon_not_applicable") });
    const { user, review } = await toReview();
    await user.type(within(review).getByLabelText("Coupon code"), "DASHAIN10");
    await user.click(within(review).getByRole("button", { name: "Apply" }));
    await within(review).findByText(/DASHAIN10 applied/);

    await user.click(within(review).getByRole("button", { name: "Place order" }));

    expect(await within(review).findByText(/This coupon can no longer be used/)).toBeVisible();
    expect(within(review).getByRole("button", { name: "Continue" })).toBeVisible();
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
const COUPON = {
  id: "cp1",
  code: "DASHAIN10",
  kind: "percent",
  value: 10,
  max_discount_paisa: 50000,
  min_order_paisa: 100000,
  valid_from: "2026-12-01T00:00:00Z",
  valid_to: null,
  max_uses: 100,
  once_per_shopper: true,
  first_order_only: false,
  active: true,
  uses: 3,
  created_at: "2026-12-01T00:00:00Z",
};

function admin(extra: Record<string, (r: Request) => Response | Promise<Response>> = {}) {
  document.cookie = "tcn_csrf=csrf-token-123; path=/";
  return mockApi({
    "GET /api/v1/auth/me": () => json(ADMIN),
    "GET /api/v1/admin/overview": () =>
      json({ pending_sellers: 0, disputes: 0, flagged_orders: 0 }),
    ...extra,
  });
}

describe("admin coupons", () => {
  it("lists coupons with their rules and uses, and switches one off", async () => {
    let active = true;
    const { requests } = admin({
      "GET /api/v1/admin/coupons": () =>
        json({ items: [{ ...COUPON, active }], total: 1, next_offset: null }),
      "PATCH /api/v1/admin/coupons/cp1": () => {
        active = false;
        return json({ ...COUPON, active });
      },
    });
    const user = userEvent.setup();

    renderApp("/admin/coupons");

    expect(await screen.findByText("DASHAIN10")).toBeVisible();
    expect(screen.getByText("10% off items, up to Rs. 500")).toBeVisible();
    expect(screen.getByText("Items worth Rs. 1,000 or more · Once per shopper")).toBeVisible();
    expect(screen.getByText(/3 of 100 used/)).toBeVisible();
    expect(screen.getByText("Active")).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Switch off DASHAIN10" }));

    expect(await screen.findByText("Switched off")).toBeVisible();
    const patch = requests.find((r) => r.method === "PATCH")!;
    expect(await patch.json()).toEqual({ active: false });
  });

  it("creates a coupon from rupees and checks the form first", async () => {
    const { requests } = admin({
      "GET /api/v1/admin/coupons": () => json({ items: [], total: 0, next_offset: null }),
      "POST /api/v1/admin/coupons": () => json({ ...COUPON, code: "WELCOME-50" }, 201),
    });
    const user = userEvent.setup();

    renderApp("/admin/coupons");
    await user.click(await screen.findByRole("button", { name: "New coupon" }));
    await user.click(screen.getByRole("button", { name: "Create coupon" }));

    expect(screen.getByText(/Use 4 to 20 letters/)).toBeVisible();
    expect(screen.getByText("Enter a whole number from 1 to 100.")).toBeVisible();
    expect(requests.some((r) => r.method === "POST")).toBe(false);

    await user.type(screen.getByLabelText("Code"), "welcome-50");
    await user.click(screen.getByRole("radio", { name: "Fixed amount (Rs)" }));
    await user.type(screen.getByLabelText("Amount off (Rs)"), "50");
    await user.type(screen.getByLabelText("Minimum items total (Rs)"), "1,000");
    await user.click(screen.getByRole("checkbox", { name: "First order only" }));
    await user.click(screen.getByRole("button", { name: "Create coupon" }));

    await waitFor(() => expect(requests.some((r) => r.method === "POST")).toBe(true));
    expect(await requests.find((r) => r.method === "POST")!.json()).toEqual({
      code: "WELCOME-50",
      kind: "fixed",
      value: 5000,
      max_discount_paisa: null,
      min_order_paisa: 100000,
      valid_from: null,
      valid_to: null,
      max_uses: null,
      once_per_shopper: true,
      first_order_only: true,
    });
    await waitFor(() => expect(screen.queryByRole("button", { name: "Create coupon" })).toBeNull());
  });

  it("says when the code is taken", async () => {
    admin({
      "GET /api/v1/admin/coupons": () => json({ items: [], total: 0, next_offset: null }),
      "POST /api/v1/admin/coupons": () => problem(409, "coupon_code_taken"),
    });
    const user = userEvent.setup();

    renderApp("/admin/coupons");
    await user.click(await screen.findByRole("button", { name: "New coupon" }));
    await user.type(screen.getByLabelText("Code"), "DASHAIN10");
    await user.type(screen.getByLabelText("Percent off (1 to 100)"), "10");
    await user.click(screen.getByRole("button", { name: "Create coupon" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "A coupon with this code already exists.",
    );
  });
});
