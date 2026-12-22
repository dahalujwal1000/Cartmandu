import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { EMPTY_CART, json, mockApi, problem } from "./mockApi";
import { renderApp } from "./renderApp";

afterEach(() => {
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

const RESULT = {
  payment_id: "p1",
  checkout_id: "c1",
  checkout_number: "CM-001001",
  method: "esewa",
  status: "completed",
  failure_reason: null,
  unpaid_items: [],
};

const FAILED = { ...RESULT, status: "failed", failure_reason: "cancelled_by_buyer" };
const KETTLE = { name_en: "Electric Kettle", name_ne: "इलेक्ट्रिक केतली", quantity: 3, in_cart: 3 };
const SHAWL = { name_en: "Wool Shawl", name_ne: null, quantity: 1, in_cart: 1 };

const NO_ORDERS = { "GET /api/v1/orders": () => json({ items: [], next_cursor: null }) };

describe("coming back from the gateway", () => {
  it("confirms with the gateway's parameters, then shows the placed order", async () => {
    const { requests } = mockApi({
      ...NO_ORDERS,
      "POST /api/v1/payments/p1/confirm": () => json(RESULT),
    });

    renderApp("/checkout/payment/p1?data=eyJzdGF0dXMiOiJDT01QTEVURSJ9");

    expect(await screen.findByText("Thank you! Order CM-001001 is placed.")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Paid with eSewa. Cartmandu holds the money until you confirm delivery with your code.",
      ),
    ).toBeInTheDocument();
    const post = requests.find((r) => r.url.endsWith("/payments/p1/confirm"))!;
    expect(await post.json()).toEqual({ params: { data: "eyJzdGF0dXMiOiJDT01QTEVURSJ9" } });
  });

  it("explains a cancelled payment and that the order was cancelled", async () => {
    mockApi({
      "POST /api/v1/payments/p1/confirm": () =>
        json({ ...RESULT, status: "failed", failure_reason: "cancelled_by_buyer" }),
    });

    renderApp("/checkout/payment/p1?result=failed");

    expect(await screen.findByRole("heading", { name: "Payment not completed" })).toBeVisible();
    expect(screen.getByText("The payment was cancelled on eSewa.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Keep shopping" })).toHaveAttribute(
      "href",
      "/products",
    );
  });

  it("leads back to the cart when all the unpaid items are in it again", async () => {
    mockApi({
      "POST /api/v1/payments/p1/confirm": () => json({ ...FAILED, unpaid_items: [KETTLE, SHAWL] }),
    });

    renderApp("/checkout/payment/p1?result=failed");

    expect(await screen.findByRole("heading", { name: "Payment not completed" })).toBeVisible();
    expect(
      screen.getByText("The order was cancelled and its items are back in your cart."),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "Go to cart" })).toHaveAttribute("href", "/cart");
    expect(screen.queryByRole("link", { name: "Keep shopping" })).not.toBeInTheDocument();
  });

  it("names the items that did not come back, and how many are missing", async () => {
    mockApi({
      "POST /api/v1/payments/p1/confirm": () =>
        json({
          ...FAILED,
          unpaid_items: [
            { ...KETTLE, in_cart: 2 },
            { ...SHAWL, in_cart: 0 },
            { ...SHAWL, name_en: "Clay Lamp" },
          ],
        }),
    });

    renderApp("/checkout/payment/p1?result=failed");

    const missing = await screen.findByRole("list", {
      name: "The order was cancelled. Its items are back in your cart, except:",
    });
    expect(
      within(missing)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual(["Electric Kettle (only 2 of 3)", "Wool Shawl"]);
    expect(screen.getByRole("link", { name: "Go to cart" })).toBeVisible();
  });

  it("does not take other things in the cart for the unpaid items", async () => {
    mockApi({
      "GET /api/v1/cart": () => json({ ...EMPTY_CART, item_count: 4 }),
      "POST /api/v1/payments/p1/confirm": () =>
        json({ ...FAILED, unpaid_items: [{ ...SHAWL, in_cart: 0 }] }),
    });

    renderApp("/checkout/payment/p1?result=failed");

    expect(
      await screen.findByText("The order was cancelled, and its items are not in your cart."),
    ).toBeVisible();
    expect(screen.queryByText(/back in your cart/)).toBeNull();
    expect(screen.getByRole("link", { name: "Keep shopping" })).toHaveAttribute(
      "href",
      "/products",
    );
  });

  it("lets the buyer check again while the gateway has not decided", async () => {
    let calls = 0;
    mockApi({
      ...NO_ORDERS,
      "POST /api/v1/payments/p1/confirm": () =>
        json(++calls === 1 ? { ...RESULT, method: "khalti", status: "initiated" } : RESULT),
    });
    const user = userEvent.setup();

    renderApp("/checkout/payment/p1?pidx=abc");
    await user.click(await screen.findByRole("button", { name: "Check again" }));

    expect(
      screen.queryByRole("heading", { name: "Khalti has not confirmed the payment yet" }),
    ).not.toBeInTheDocument();
    expect(await screen.findByText("Thank you! Order CM-001001 is placed.")).toBeInTheDocument();
    expect(calls).toBe(2);
  });

  it("says when the payment service cannot be reached, and tries again", async () => {
    let calls = 0;
    mockApi({
      "POST /api/v1/payments/p1/confirm": () =>
        ++calls === 1
          ? problem(503, "payment_gateway_unavailable")
          : json({ ...RESULT, status: "failed", failure_reason: "expired" }),
    });
    const user = userEvent.setup();

    renderApp("/checkout/payment/p1");
    await user.click(await screen.findByRole("button", { name: "Try again" }));

    expect(
      await screen.findByText("The eSewa payment page expired before the payment was made."),
    ).toBeInTheDocument();
  });

  it("tells the buyer a payment after cancelling is being refunded", async () => {
    mockApi({
      "POST /api/v1/payments/p1/confirm": () =>
        json({ ...RESULT, failure_reason: "paid_after_cancel_refund_due" }),
    });

    renderApp("/checkout/payment/p1");

    expect(
      await screen.findByRole("heading", {
        name: "Your payment arrived after the order was cancelled",
      }),
    ).toBeVisible();
  });
});

describe("mock payment page", () => {
  it("pays and returns to the payment page with a test reference", async () => {
    const { requests } = mockApi({
      ...NO_ORDERS,
      "POST /api/v1/payments/p1/confirm": () => json(RESULT),
    });
    const back = encodeURIComponent(`${window.location.origin}/checkout/payment/p1`);
    const user = userEvent.setup();

    renderApp(`/pay/mock?payment=p1&amount=250000&method=esewa&return=${back}`);
    expect(await screen.findByRole("heading", { name: "Test payment: eSewa" })).toBeVisible();
    expect(screen.getByText(/2,500/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Pay (test)" }));

    expect(await screen.findByText("Thank you! Order CM-001001 is placed.")).toBeInTheDocument();
    const post = requests.find((r) => r.url.endsWith("/confirm"))!;
    const body = (await post.json()) as { params: Record<string, string> };
    expect(body.params.status).toBe("success");
    expect(body.params.ref).toMatch(/^MOCK-/);
  });

  it("refuses to send the buyer anywhere but this app's payment page", async () => {
    mockApi();
    const elsewhere = encodeURIComponent("https://example.com/checkout/payment/p1");

    renderApp(`/pay/mock?payment=p1&amount=250000&method=esewa&return=${elsewhere}`);

    expect(await screen.findByText("This payment link is not valid.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Pay (test)" })).not.toBeInTheDocument();
  });
});

describe("refunds on the order page", () => {
  const ORDER = {
    id: "ord1",
    number: "CM-001001-1",
    checkout_id: "c1",
    placed_at: "2026-12-07T14:30:00Z",
    payment_method: "khalti",
    seller_id: "s1",
    seller_name: "Patan Mart",
    item_count: 1,
    total_paisa: 200000,
    first_item: null,
    items: [],
    subtotal_paisa: 200000,
    delivery_fee_paisa: 0,
    discount_paisa: 0,
    deposit_paisa: 0,
    ships_from_district: "Kathmandu",
    earliest_date: "2026-12-08",
    latest_date: "2026-12-09",
    address: {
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
      quality_flags: [],
    },
    can_cancel: false,
  };

  it("shows that the money went back to Khalti", async () => {
    mockApi({
      "GET /api/v1/orders/ord1": () =>
        json({
          ...ORDER,
          status: "REFUNDED",
          events: [],
          refund: { state: "sent", amount_paisa: 200000, method: "khalti" },
        }),
    });

    renderApp("/orders/ord1");

    expect(await screen.findByText(/was refunded to your Khalti account\.$/)).toBeInTheDocument();
  });

  it("explains a timed-out order in words", async () => {
    mockApi({
      "GET /api/v1/orders/ord1": () =>
        json({
          ...ORDER,
          status: "CANCELLED",
          refund: null,
          events: [
            { status: "PLACED", at: "2026-12-07T14:30:00Z", by: "buyer", reason: null },
            {
              status: "CANCELLED",
              at: "2026-12-07T15:01:00Z",
              by: "system",
              reason: "payment_timeout",
            },
          ],
        }),
    });

    renderApp("/orders/ord1");

    expect(
      await screen.findByText("This order was cancelled before any money was taken."),
    ).toBeInTheDocument();
    const history = screen.getByRole("region", { name: "History" });
    await waitFor(() =>
      expect(within(history).getByText(/not paid within 30 minutes/)).toBeInTheDocument(),
    );
  });
});
