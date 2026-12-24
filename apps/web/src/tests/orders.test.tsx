import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { json, mockApi, problem } from "./mockApi";
import { renderApp } from "./renderApp";

afterEach(() => {
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
  vi.useRealTimers();
});

/** Fakes the date only, so Testing Library still waits on real timers. */
function pinClock(iso: string) {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(iso) });
}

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

const CART = {
  groups: [
    {
      seller_id: "s1",
      seller_name: "Patan Mart",
      seller_verified: true,
      ships_from_district: "Kathmandu",
      items: [ITEM],
      subtotal_paisa: 200000,
      delivery_fee_paisa: 0,
    },
  ],
  item_count: 1,
  subtotal_paisa: 200000,
  delivery_fee_paisa: 0,
  total_paisa: 200000,
  can_checkout: true,
};

const ADDRESS = {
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
};

const SAVED = { ...ADDRESS, id: "a1", is_default: true, quality_flags: [] };

function quote(total = 200000) {
  return {
    address: { ...ADDRESS, quality_flags: [] },
    shipments: [
      {
        seller_id: "s1",
        seller_name: "Patan Mart",
        seller_verified: true,
        ships_from_district: "Kathmandu",
        items: [ITEM],
        subtotal_paisa: 200000,
        delivery_fee_paisa: total - 200000,
        zone: "local",
        days_min: 1,
        days_max: 2,
        earliest_date: "2026-12-08",
        latest_date: "2026-12-09",
        cod_available: true,
      },
    ],
    subtotal_paisa: 200000,
    delivery_fee_paisa: total - 200000,
    total_paisa: total,
    payment_options: [
      { method: "cod", available: true, reason: null },
      { method: "esewa", available: false, reason: "coming_soon" },
      { method: "khalti", available: false, reason: "coming_soon" },
    ],
  };
}

const SUMMARY = {
  id: "ord1",
  number: "CM-001001-1",
  checkout_id: "c1",
  placed_at: "2026-12-07T14:30:00Z",
  status: "COD_PENDING",
  payment_method: "cod",
  seller_id: "s1",
  seller_name: "Patan Mart",
  item_count: 1,
  total_paisa: 200000,
  first_item: { ...ITEM, id: "oi1" },
};

const DETAIL = {
  ...SUMMARY,
  items: [{ ...ITEM, id: "oi1" }],
  subtotal_paisa: 200000,
  delivery_fee_paisa: 0,
  discount_paisa: 0,
  deposit_paisa: 0,
  ships_from_district: "Kathmandu",
  earliest_date: "2026-12-08",
  latest_date: "2026-12-09",
  address: { ...ADDRESS, quality_flags: [] },
  events: [
    { status: "PLACED", at: "2026-12-07T14:30:00Z", by: "buyer", reason: null },
    { status: "COD_PENDING", at: "2026-12-07T14:30:01Z", by: "system", reason: null },
  ],
  can_cancel: true,
};

function signedIn(extra: Parameters<typeof mockApi>[0] = {}) {
  document.cookie = "tcn_csrf=csrf-token-123; path=/";
  return mockApi({
    "GET /api/v1/auth/me": () => json(BUYER),
    "GET /api/v1/cart": () => json(CART),
    "GET /api/v1/addresses": () => json([SAVED]),
    ...extra,
  });
}

async function reachReview() {
  const user = userEvent.setup();
  renderApp("/checkout");
  const radio = await screen.findByRole("radio", { name: /Pulchowk/ });
  await waitFor(() => expect(radio).toBeChecked());
  await user.click(screen.getByRole("button", { name: "Continue" }));
  const review = await screen.findByRole("region", { name: "2. Review your order" });
  return { user, review };
}

describe("placing an order", () => {
  it("places a cash on delivery order and shows it in the orders list", async () => {
    const { requests } = signedIn({
      "POST /api/v1/checkout/quote": () => json(quote()),
      "POST /api/v1/checkout": () =>
        json(
          {
            checkout_id: "c1",
            number: "CM-001001",
            payment_method: "cod",
            total_paisa: 200000,
            orders: [
              {
                id: "ord1",
                number: "CM-001001-1",
                status: "COD_PENDING",
                seller_name: "Patan Mart",
                total_paisa: 200000,
              },
            ],
            payment: null,
          },
          201,
        ),
      "GET /api/v1/orders": () => json({ items: [SUMMARY], next_cursor: null }),
    });

    const { user, review } = await reachReview();
    await user.click(within(review).getByRole("button", { name: "Place order" }));

    expect(await screen.findByText("Thank you! Order CM-001001 is placed.")).toBeInTheDocument();
    expect(screen.getByText("Pay in cash when it arrives.")).toBeInTheDocument();
    // The list loads after the page appears.
    expect(await screen.findByRole("link", { name: "Order CM-001001-1" })).toHaveAttribute(
      "href",
      "/orders/ord1",
    );
    const post = requests.find((r) => r.method === "POST" && r.url.endsWith("/api/v1/checkout"))!;
    expect(await post.json()).toEqual({
      address_id: "a1",
      gift: false,
      payment_method: "cod",
      expected_total_paisa: 200000,
    });
    expect(post.headers.get("Idempotency-Key")).toMatch(/^[0-9a-f-]{36}$/);
    expect(post.headers.get("X-CSRF-Token")).toBe("csrf-token-123");
  });

  it("retries with the same key, and asks for a re-check when prices changed", async () => {
    let quotes = 0;
    const { requests } = signedIn({
      "POST /api/v1/checkout/quote": () => json(quote(++quotes === 1 ? 200000 : 205000)),
      "POST /api/v1/checkout": () => problem(409, "price_changed"),
    });

    const { user, review } = await reachReview();
    const button = within(review).getByRole("button", { name: "Place order" });
    await user.click(button);
    expect(
      await within(review).findByText(/Prices or delivery fees changed since you reviewed/),
    ).toBeInTheDocument();
    await user.click(button);

    const keys = requests
      .filter((r) => r.method === "POST" && r.url.endsWith("/api/v1/checkout"))
      .map((r) => r.headers.get("Idempotency-Key"));
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);

    // "Continue" prices the cart again; the new total shows and a new key will be used.
    await user.click(within(review).getByRole("button", { name: "Continue" }));
    expect(
      await within(
        await screen.findByRole("region", { name: "2. Review your order" }),
      ).findAllByText("Rs. 2,050"),
    ).not.toHaveLength(0);
  });

  it("says so when the order was already sent with other details", async () => {
    signedIn({
      "POST /api/v1/checkout/quote": () => json(quote(200000)),
      "POST /api/v1/checkout": () => problem(409, "idempotency_key_reused"),
    });

    const { user, review } = await reachReview();
    await user.click(within(review).getByRole("button", { name: "Place order" }));

    expect(await within(review).findByText(/You already sent this order/)).toBeInTheDocument();
  });
});

describe("orders", () => {
  it("puts a waiting rider above newer cancelled and confirmed orders", async () => {
    signedIn({
      "GET /api/v1/orders": (request) => {
        const params = new URL(request.url).searchParams;
        const rows = [
          { ...SUMMARY, id: "cancel", number: "CANCEL", status: "CANCELLED" },
          SUMMARY,
          { ...SUMMARY, id: "door", number: "DOOR", status: "DELIVERED_AWAITING_OTP" },
        ];
        return json({
          items: rows.filter(
            (r) =>
              (!params.get("status") || r.status === params.get("status")) &&
              r.number.toLowerCase().includes(params.get("q") ?? ""),
          ),
          next_cursor: null,
        });
      },
    });
    renderApp("/orders");
    const rows = await screen.findAllByRole("heading", { level: 2, name: /Order / });
    expect(rows[0]).toHaveTextContent("Order DOOR");
    expect(rows[2]).toHaveTextContent("Order CANCEL");
    const user = userEvent.setup();
    const search = screen.getByRole("searchbox", { name: /Order number/ });
    await user.type(search, "door");
    await waitFor(() => expect(screen.queryByText("Order CANCEL")).toBeNull());
    await user.selectOptions(screen.getByRole("combobox", { name: "Order status" }), "CANCELLED");
    expect(await screen.findByText(/Matching orders shown · 0/)).toHaveTextContent("0");
    await user.clear(search);
    expect(await screen.findByText("Order CANCEL")).toBeVisible();
    expect(screen.queryByText("Order DOOR")).toBeNull();
  });
  it("shows an empty list with a way back to shopping", async () => {
    signedIn({ "GET /api/v1/orders": () => json({ items: [], next_cursor: null }) });

    renderApp("/orders");

    expect(await screen.findByText("No orders yet.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "My orders" })).toBeInTheDocument();
  });

  it("tells guests these are the orders from this browser", async () => {
    mockApi({ "GET /api/v1/orders": () => json({ items: [SUMMARY], next_cursor: null }) });

    renderApp("/orders");

    expect(
      await screen.findByRole("heading", { name: "Orders on this device" }),
    ).toBeInTheDocument();
    expect(await screen.findByText("Confirmed · pay on delivery")).toBeInTheDocument();
    expect(screen.getByText(/You checked out as a guest/)).toBeInTheDocument();
  });

  it("does not tell someone without orders that they checked out as a guest", async () => {
    mockApi();

    renderApp("/orders");

    expect(await screen.findByText("No orders on this device")).toBeVisible();
    expect(screen.queryByText(/checked out as a guest/)).not.toBeInTheDocument();
    const page = within(screen.getByRole("main"));
    expect(page.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
    expect(page.getByRole("link", { name: "Start shopping" })).toBeVisible();
  });

  it("explains expired codes and deducts COD deposits at the door", async () => {
    signedIn({
      "GET /api/v1/orders/ord1": () =>
        json({
          ...DETAIL,
          status: "DELIVERED_AWAITING_OTP",
          total_paisa: 210000,
          deposit_paisa: 21000,
          delivery_code_expires_at: "2001-01-01T00:00:00Z",
        }),
    });
    renderApp("/orders/ord1");
    expect(await screen.findByText(/This code has expired/)).toBeVisible();
    expect(screen.getByText("Then pay Rs. 1,890 in cash")).toBeVisible();
  });
  it("shows an order's progress, items and history", async () => {
    pinClock("2026-12-08T06:00:00Z");
    signedIn({ "GET /api/v1/orders/ord1": () => json(DETAIL) });

    renderApp("/orders/ord1");

    expect(await screen.findByRole("heading", { name: "Order CM-001001-1" })).toBeInTheDocument();
    const progress = screen.getByRole("region", { name: "Order progress" });
    expect(within(progress).getByText("Placed").closest("li")).toHaveAttribute(
      "aria-current",
      "step",
    );
    expect(
      within(progress).getByText(
        "Expected Tue 8 Dec (22 Mangsir 2083 BS) to Wed 9 Dec (23 Mangsir 2083 BS)",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Electric Kettle" })).toHaveAttribute(
      "href",
      "/products/kettle",
    );
    const history = screen.getByRole("region", { name: "History" });
    expect(within(history).getAllByRole("listitem")).toHaveLength(2);
    expect(within(history).getByText(/You$/)).toBeInTheDocument();
  });

  it("names the size of an ordered item", async () => {
    const shoe = { ...DETAIL.items[0], variant_attributes: { size: "EU 41" } };
    signedIn({ "GET /api/v1/orders/ord1": () => json({ ...DETAIL, items: [shoe] }) });

    renderApp("/orders/ord1");

    expect(await screen.findByText("Size: EU 41")).toBeVisible();
  });

  // DETAIL is expected by 9 Dec. Kathmandu is UTC+05:45, so 10 Dec starts there at 18:15 UTC.
  it("keeps the expected days until the last one ends in Nepal", async () => {
    pinClock("2026-12-09T18:14:00Z");
    signedIn({ "GET /api/v1/orders/ord1": () => json(DETAIL) });

    renderApp("/orders/ord1");

    const progress = await screen.findByRole("region", { name: "Order progress" });
    expect(progress).toHaveTextContent("Expected Tue 8 Dec");
    expect(progress).not.toHaveTextContent("late");
  });

  it("says an order is late once its last expected day has passed", async () => {
    pinClock("2026-12-09T18:15:00Z");
    signedIn({ "GET /api/v1/orders/ord1": () => json(DETAIL) });

    renderApp("/orders/ord1");

    const progress = await screen.findByRole("region", { name: "Order progress" });
    expect(progress).toHaveTextContent(
      "This order is late. It was due by Wed 9 Dec (23 Mangsir 2083 BS). You can still cancel it.",
    );
    expect(progress).not.toHaveTextContent("Expected");
  });

  it("does not offer to cancel a late order that has shipped", async () => {
    pinClock("2026-12-22T06:00:00Z");
    const shipped = { ...DETAIL, status: "SHIPPED", can_cancel: false };
    signedIn({ "GET /api/v1/orders/ord1": () => json(shipped) });

    renderApp("/orders/ord1");

    const progress = await screen.findByRole("region", { name: "Order progress" });
    expect(progress).toHaveTextContent("This order is late.");
    expect(progress).not.toHaveTextContent("cancel");
  });

  it.each(["PAYMENT_PENDING", "COMPLETED", "RETURN_REQUESTED", "DISPUTED"])(
    "does not call an old order late when it is %s",
    async (status) => {
      pinClock("2026-12-22T06:00:00Z");
      const old = { ...DETAIL, status, can_cancel: false };
      signedIn({ "GET /api/v1/orders/ord1": () => json(old) });

      renderApp("/orders/ord1");

      const progress = await screen.findByRole("region", { name: "Order progress" });
      expect(progress).not.toHaveTextContent(/late|Expected/);
    },
  );

  it("cancels an order with a reason", async () => {
    const { requests } = signedIn({
      "GET /api/v1/orders/ord1": () => json(DETAIL),
      "POST /api/v1/orders/ord1/cancel": () =>
        json({
          ...DETAIL,
          status: "CANCELLED",
          can_cancel: false,
          events: [
            ...DETAIL.events,
            {
              status: "CANCELLED",
              at: "2026-12-07T15:00:00Z",
              by: "buyer",
              reason: "ordered twice",
            },
          ],
        }),
    });
    const user = userEvent.setup();

    renderApp("/orders/ord1");
    await user.click(await screen.findByRole("button", { name: "Cancel order" }));
    await user.type(screen.getByLabelText("Reason (optional)"), "ordered twice");
    await user.click(screen.getByRole("button", { name: "Yes, cancel it" }));

    expect(await screen.findAllByText("Cancelled")).not.toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Cancel order" })).not.toBeInTheDocument();
    const post = requests.find((r) => r.url.endsWith("/cancel"))!;
    expect(await post.json()).toEqual({ reason: "ordered twice" });
    expect(post.headers.get("Idempotency-Key")).toBe("cancel-ord1");
  });

  it("explains when an order cannot be cancelled any more", async () => {
    signedIn({
      "GET /api/v1/orders/ord1": () => json(DETAIL),
      "POST /api/v1/orders/ord1/cancel": () => problem(409, "illegal_transition"),
    });
    const user = userEvent.setup();

    renderApp("/orders/ord1");
    await user.click(await screen.findByRole("button", { name: "Cancel order" }));
    await user.click(screen.getByRole("button", { name: "Yes, cancel it" }));

    expect(await screen.findByText("This order can no longer be cancelled.")).toBeInTheDocument();
  });

  it("says when an order does not exist", async () => {
    signedIn({ "GET /api/v1/orders/missing": () => problem(404, "order_not_found") });

    renderApp("/orders/missing");

    expect(await screen.findByText("We could not find that order.")).toBeInTheDocument();
  });
});

const DELIVERED = {
  ...DETAIL,
  status: "COMPLETED",
  can_cancel: false,
  can_return: true,
  can_report: true,
  return_until: "2026-12-16T10:00:00Z",
  issues: [],
  cash_refund_paisa: 0,
};

describe("after delivery", () => {
  it("lets the buyer return a delivered order within the window", async () => {
    const { requests } = signedIn({
      "GET /api/v1/orders/ord1": () => json(DELIVERED),
      "POST /api/v1/orders/ord1/return": () =>
        json({
          ...DELIVERED,
          status: "RETURN_REQUESTED",
          can_return: false,
          can_report: false,
          return_until: null,
          issues: [
            {
              kind: "return",
              reason: "damaged",
              details: "Cracked lid",
              created_at: "2026-12-10T10:00:00Z",
            },
          ],
        }),
    });
    const user = userEvent.setup();

    renderApp("/orders/ord1");
    expect(await screen.findByText(/You can return or report a problem until/)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Return this order" }));
    await user.click(screen.getByRole("radio", { name: "It arrived damaged" }));
    await user.type(screen.getByLabelText("Tell the seller more"), "Cracked lid");
    await user.click(screen.getByRole("button", { name: "Request return" }));

    expect(await screen.findByText(/Return requested\./)).toBeVisible();
    const post = requests.find((r) => r.url.endsWith("/return"))!;
    expect(await post.json()).toEqual({
      reason: "damaged",
      details: "Cracked lid",
      photo_ids: [],
    });
    expect(post.headers.get("Idempotency-Key")).toMatch(/^[0-9a-f-]{36}$/);
    expect(screen.queryByRole("button", { name: "Report a problem" })).not.toBeInTheDocument();
  });

  it("hides return and report once the window has closed", async () => {
    signedIn({
      "GET /api/v1/orders/ord1": () =>
        json({ ...DELIVERED, can_return: false, can_report: false, return_until: null }),
    });

    renderApp("/orders/ord1");
    await screen.findByRole("heading", { name: /CM-001001-1/ });
    expect(screen.queryByRole("button", { name: "Return this order" })).not.toBeInTheDocument();
    expect(screen.queryByText(/You can return/)).not.toBeInTheDocument();
  });

  it("asks for details when the reason is something else", async () => {
    const { requests } = signedIn({ "GET /api/v1/orders/ord1": () => json(DELIVERED) });
    const user = userEvent.setup();

    renderApp("/orders/ord1");
    await user.click(await screen.findByRole("button", { name: "Report a problem" }));
    await user.click(screen.getByRole("radio", { name: "Something else" }));
    await user.click(screen.getByRole("button", { name: "Send to Cartmandu" }));

    expect(await screen.findByText("Describe the problem in a few words.")).toBeVisible();
    expect(requests.some((r) => r.url.endsWith("/problem"))).toBe(false);
  });

  it("tells a cash-on-delivery buyer how the cash comes back", async () => {
    signedIn({
      "GET /api/v1/orders/ord1": () =>
        json({
          ...DELIVERED,
          status: "REFUNDED",
          can_return: false,
          can_report: false,
          return_until: null,
          cash_refund_paisa: 150000,
        }),
    });

    renderApp("/orders/ord1");
    expect(
      await screen.findByText(/is returned in cash when the item is collected/),
    ).toHaveTextContent("1,500");
  });
});

describe("what the order page says as an order goes on", () => {
  type Event = { status: string; by: string; reason: string | null };
  const event = (status: string, by = "system", reason: string | null = null) => ({
    status,
    at: "2026-12-10T10:00:00Z",
    by,
    reason,
  });
  const ARRIVED = [
    event("PLACED", "buyer"),
    event("COD_PENDING"),
    event("SHIPPED", "seller"),
    event("DELIVERED_AWAITING_OTP", "rider"),
    event("COMPLETED", "rider"),
  ];
  const issue = (kind: string) => ({
    kind,
    reason: "damaged",
    details: "Cracked lid",
    created_at: "2026-12-10T10:00:00Z",
  });

  function open(order: object) {
    signedIn({ "GET /api/v1/orders/ord1": () => json({ ...DELIVERED, ...order }) });
    renderApp("/orders/ord1");
    return screen.findByRole("heading", { name: /CM-001001-1/ });
  }

  it.each(["PAYMENT_PENDING", "RETURN_REQUESTED", "DISPUTED", "COMPLETED"])(
    "gives no delivery date when nothing is on its way (%s)",
    async (status) => {
      await open({ status });

      expect(screen.queryByText(/^Expected/)).not.toBeInTheDocument();
    },
  );

  it("keeps the steps a reported order had reached", async () => {
    await open({ status: "DISPUTED", events: [...ARRIVED, event("DISPUTED", "buyer")] });

    const progress = screen.getByRole("region", { name: "Order progress" });
    expect(within(progress).getByText("Delivered").closest("li")).toHaveAttribute(
      "aria-current",
      "step",
    );
  });

  it.each<[string, string, Event[], string]>([
    ["return", "RETURN_REQUESTED", [], "Return requested."],
    [
      "return",
      "DISPUTED",
      [event("DISPUTED", "seller", "Looks used")],
      "The seller asked Cartmandu to decide about your return.",
    ],
    ["return", "REFUNDED", [event("REFUNDED", "seller")], "Your return was accepted."],
    [
      "return",
      "COMPLETED",
      [event("COMPLETED", "seller", "Looks used")],
      "Your return was refused. Reason: Looks used",
    ],
    ["problem", "DISPUTED", [], "Sent to Cartmandu."],
    [
      "problem",
      "REFUNDED",
      [event("REFUNDED", "admin")],
      "Cartmandu agreed with you. You get your money back.",
    ],
    [
      "problem",
      "COMPLETED",
      [event("COMPLETED", "admin", "Photo shows no damage")],
      "Cartmandu closed your report without a refund. Reason: Photo shows no damage",
    ],
  ])("says what became of a %s (%s)", async (kind, status, after, words) => {
    const asked = event(kind === "return" ? "RETURN_REQUESTED" : "DISPUTED", "buyer");
    await open({ status, events: [...ARRIVED, asked, ...after], issues: [issue(kind)] });

    const box = screen.getByRole("region", { name: "After delivery" });
    expect(within(box).getByRole("status")).toHaveTextContent(words);
  });

  it("offers a receipt once the order counts", async () => {
    await open({});
    expect(screen.getByRole("link", { name: /receipt/i })).toBeVisible();
  });

  it.each(["PAYMENT_PENDING", "CANCELLED"])("offers no receipt for %s", async (status) => {
    await open({ status });
    expect(screen.queryByRole("link", { name: /receipt/i })).not.toBeInTheDocument();
  });

  it("leads from a delivered item to its review form", async () => {
    await open({});
    expect(
      screen.getByRole("link", { name: "Rate this product: Electric Kettle" }),
    ).toHaveAttribute("href", "/products/kettle#reviews");
  });

  it("does not ask for a rating before delivery, nor from a guest", async () => {
    await open({ status: "SHIPPED" });
    expect(screen.queryByRole("link", { name: /^Rate this/ })).not.toBeInTheDocument();
    cleanup();

    mockApi({ "GET /api/v1/orders/ord1": () => json(DELIVERED) });
    renderApp("/orders/ord1");
    await screen.findByRole("heading", { name: /CM-001001-1/ });
    expect(screen.queryByRole("link", { name: /^Rate this/ })).not.toBeInTheDocument();
  });
});

describe("high-risk cash on delivery", () => {
  it("asks for a deposit and sends the chosen gateway", async () => {
    const highRisk = {
      ...quote(),
      payment_options: [
        {
          method: "cod",
          available: true,
          reason: null,
          deposit_paisa: 21000,
          deposit_reasons: ["previous_failed_deliveries", "high_order_value"],
        },
        { method: "esewa", available: true, reason: null, deposit_paisa: 0 },
        { method: "khalti", available: true, reason: null, deposit_paisa: 0 },
      ],
    };
    const assign = vi.fn();
    const original = window.location;
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...original, assign },
    });
    const { requests } = signedIn({
      "POST /api/v1/checkout/quote": () => json(highRisk),
      "POST /api/v1/checkout": () =>
        json(
          {
            checkout_id: "c1",
            number: "CM-001001",
            payment_method: "cod",
            total_paisa: 200000,
            deposit_paisa: 21000,
            orders: [],
            payment: { url: "http://localhost:5173/pay/mock?payment=p1", form_fields: {} },
          },
          201,
        ),
    });

    try {
      const { user, review } = await reachReview();
      expect(
        within(review).getByText(
          "This order needs a deposit of Rs. 210, paid online now. You pay the remaining Rs. 1,790 in cash on delivery.",
        ),
      ).toBeInTheDocument();
      const why = within(review).getByText("Why a deposit (from our cash-on-delivery risk check):");
      expect(
        within(why.parentElement!)
          .getAllByRole("listitem")
          .map((li) => li.textContent),
      ).toEqual(["Earlier deliveries were refused or failed", "High order value"]);
      await user.selectOptions(within(review).getByLabelText("Pay the deposit with"), "khalti");
      await user.click(within(review).getByRole("button", { name: "Place order" }));

      await waitFor(() =>
        expect(assign).toHaveBeenCalledWith("http://localhost:5173/pay/mock?payment=p1"),
      );
      const post = requests.find((r) => r.method === "POST" && r.url.endsWith("/api/v1/checkout"))!;
      expect(await post.json()).toMatchObject({ payment_method: "cod", deposit_method: "khalti" });
    } finally {
      Object.defineProperty(window, "location", { configurable: true, value: original });
    }
  });

  it("explains when the deposit cannot be paid yet", async () => {
    signedIn({
      "POST /api/v1/checkout/quote": () =>
        json({
          ...quote(),
          payment_options: [
            {
              method: "cod",
              available: false,
              reason: "deposit_unavailable",
              deposit_paisa: 21000,
            },
            { method: "esewa", available: false, reason: "coming_soon", deposit_paisa: 0 },
            { method: "khalti", available: false, reason: "coming_soon", deposit_paisa: 0 },
          ],
        }),
    });

    const { review } = await reachReview();

    expect(
      within(review).getByText("Needs an online deposit, not available yet"),
    ).toBeInTheDocument();
    expect(within(review).getByRole("button", { name: "Place order" })).toBeDisabled();
  });

  it("shows the deposit and the cash still due on the order page", async () => {
    signedIn({ "GET /api/v1/orders/ord1": () => json({ ...DETAIL, deposit_paisa: 21000 }) });

    renderApp("/orders/ord1");

    expect(await screen.findByText("Deposit paid online")).toBeInTheDocument();
    expect(screen.getByText("Cash to pay on delivery").nextSibling).toHaveTextContent("Rs. 1,790");
  });
});

describe("buy again", () => {
  it("refills the cart from a delivered order and names what could not come back", async () => {
    const { requests } = signedIn({
      "GET /api/v1/orders/ord1": () => json(DELIVERED),
      "POST /api/v1/orders/ord1/buy-again": () =>
        json({
          added: [
            { product_slug: "kettle", name_en: "Electric Kettle", name_ne: null, quantity: 1 },
          ],
          unavailable: [
            {
              product_slug: "shawl",
              name_en: "Pashmina Shawl",
              name_ne: null,
              reason: "out_of_stock",
            },
          ],
          cart: CART,
        }),
    });
    const user = userEvent.setup();
    renderApp("/orders/ord1");

    await user.click(await screen.findByRole("button", { name: "Buy again" }));

    expect(await screen.findByRole("heading", { level: 1, name: /cart/i })).toBeInTheDocument();
    const notice = screen.getByRole("status", { name: "Buy again" });
    expect(notice).toHaveTextContent("Added 1 item from order CM-001001-1 at today's prices.");
    expect(notice).toHaveTextContent("Pashmina Shawl: out of stock");
    expect(requests.some((r) => r.url.endsWith("/orders/ord1/buy-again"))).toBe(true);
  });

  it("is offered on finished orders in the orders list", async () => {
    signedIn({
      "GET /api/v1/orders": () =>
        json({
          items: [SUMMARY, { ...SUMMARY, id: "ord2", number: "CM-001002-1", status: "COMPLETED" }],
          next_cursor: null,
        }),
    });
    renderApp("/orders");
    await screen.findByRole("link", { name: "Order CM-001002-1" });
    expect(screen.getAllByRole("button", { name: "Buy again" })).toHaveLength(1);
  });

  it("is not offered while an order is still on its way", async () => {
    signedIn({ "GET /api/v1/orders/ord1": () => json(DETAIL) });
    renderApp("/orders/ord1");
    await screen.findByRole("heading", { level: 1, name: /CM-001001-1/ });
    expect(screen.queryByRole("button", { name: "Buy again" })).toBeNull();
  });
});

describe("gift orders (N4)", () => {
  const PLACED = {
    checkout_id: "c1",
    number: "CM-001001",
    payment_method: "cod",
    total_paisa: 200000,
    orders: [],
    payment: null,
  };

  it("sends a gift message, counts characters and says where the code goes", async () => {
    const { requests } = signedIn({
      "POST /api/v1/checkout/quote": () => json(quote()),
      "POST /api/v1/checkout": () => json(PLACED, 201),
    });
    const { user, review } = await reachReview();

    expect(within(review).queryByRole("textbox", { name: "Gift message" })).toBeNull();
    await user.click(within(review).getByRole("checkbox", { name: "This is a gift" }));
    const message = within(review).getByRole("textbox", { name: "Gift message" });
    expect(message).toHaveAttribute("maxLength", "200");
    await user.type(message, "Happy Dashain!");

    expect(within(review).getByText("14 / 200")).toBeInTheDocument();
    expect(within(review).getByText(/At the door the rider asks for a 6-digit code/)).toBeVisible();
    expect(
      within(review).getByText("With cash on delivery, the recipient pays Rs. 2,000 at the door."),
    ).toBeVisible();

    await user.click(within(review).getByRole("button", { name: "Place order" }));
    await waitFor(() =>
      expect(requests.some((r) => r.url.endsWith("/api/v1/checkout"))).toBe(true),
    );
    const placed = requests.find((r) => r.url.endsWith("/api/v1/checkout"))!;
    expect(await placed.json()).toMatchObject({ gift: true, gift_message: "Happy Dashain!" });
  });

  it("sends no gift message when the box is not ticked", async () => {
    const { requests } = signedIn({
      "POST /api/v1/checkout/quote": () => json(quote()),
      "POST /api/v1/checkout": () => json(PLACED, 201),
    });
    const { user, review } = await reachReview();

    await user.click(within(review).getByRole("button", { name: "Place order" }));
    await waitFor(() =>
      expect(requests.some((r) => r.url.endsWith("/api/v1/checkout"))).toBe(true),
    );
    const body = await requests.find((r) => r.url.endsWith("/api/v1/checkout"))!.json();
    expect(body).toMatchObject({ gift: false });
    expect(body).not.toHaveProperty("gift_message");
  });

  it("shows the message and a gift slip link on a gift order", async () => {
    signedIn({
      "GET /api/v1/orders/ord1": () =>
        json({ ...DETAIL, is_gift: true, gift_message: "<b>Love</b> from Pokhara" }),
    });
    renderApp("/orders/ord1");
    await screen.findByRole("heading", { level: 1, name: /CM-001001-1/ });

    expect(screen.getByText("<b>Love</b> from Pokhara")).toBeVisible();
    expect(screen.getByRole("link", { name: "Print gift slip" })).toHaveAttribute(
      "href",
      "/orders/ord1/gift-slip",
    );
  });
});
