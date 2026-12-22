import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { json, mockApi, problem } from "./mockApi";
import { renderApp } from "./renderApp";

const ESEWA = "https://rc-epay.esewa.com.np/api/epay/main/v2/form";

// Rs. 7,100 covers this order (Rs. 2,000) and another one placed together with it.
const WAITING = {
  id: "ord1",
  number: "CM-001001-1",
  checkout_id: "c1",
  placed_at: "2026-12-22T08:20:00Z",
  status: "PAYMENT_PENDING",
  payment_method: "esewa",
  seller_id: "s1",
  seller_name: "Patan Mart",
  item_count: 1,
  total_paisa: 200000,
  first_item: null,
  payment_due: { amount_paisa: 710000, method: "esewa", pay_by: "2026-12-22T08:50:00Z" },
};

const DETAIL = {
  ...WAITING,
  items: [],
  subtotal_paisa: 200000,
  delivery_fee_paisa: 0,
  discount_paisa: 0,
  deposit_paisa: 0,
  ships_from_district: "Kathmandu",
  earliest_date: "2026-12-23",
  latest_date: "2026-12-24",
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
  events: [],
  can_cancel: true,
};

afterEach(() => vi.restoreAllMocks());

describe("an order that is not paid yet", () => {
  it("says what to pay and until when, and leads back to the payment page", async () => {
    const submit = vi.spyOn(HTMLFormElement.prototype, "submit").mockImplementation(() => {});
    mockApi({
      "GET /api/v1/orders/ord1": () => json(DETAIL),
      "POST /api/v1/orders/ord1/pay": () =>
        json({ url: ESEWA, form_fields: { total_amount: "7100" } }),
    });

    renderApp("/orders/ord1");

    const box = await screen.findByRole("region", { name: "Waiting for your payment" });
    expect(box).toHaveTextContent(
      "Pay with eSewa before 14:35, or the order is cancelled and its items go back in your cart.",
    );
    expect(box).toHaveTextContent("One payment covers everything you ordered together.");
    await userEvent.click(within(box).getByRole("button", { name: "Pay Rs. 7,100 now" }));

    // The page stays busy while eSewa opens, so a slow connection does not look like a dead tap.
    expect(await within(box).findByRole("button", { name: "Opening eSewa…" })).toBeDisabled();
    expect(submit).toHaveBeenCalledOnce();
    expect(document.querySelector(`form[action="${ESEWA}"] input[name=total_amount]`)).toHaveValue(
      "7100",
    );
  });

  it("can be paid from the orders list, where nothing can be tracked yet", async () => {
    mockApi({ "GET /api/v1/orders": () => json({ items: [WAITING], next_cursor: null }) });

    renderApp("/orders");

    expect(await screen.findByRole("button", { name: "Pay Rs. 7,100 now" })).toBeVisible();
    expect(
      screen.getByText("Pay with eSewa before 14:35, or the order is cancelled."),
    ).toBeVisible();
    expect(screen.queryByText("Track order")).not.toBeInTheDocument();
  });

  it("asks a cash buyer only for the deposit", async () => {
    const due = { ...WAITING.payment_due, amount_paisa: 21000 };
    mockApi({
      "GET /api/v1/orders/ord1": () =>
        json({ ...DETAIL, payment_method: "cod", deposit_paisa: 21000, payment_due: due }),
    });

    renderApp("/orders/ord1");

    expect(
      await screen.findByRole("button", { name: "Pay the Rs. 210 deposit now" }),
    ).toBeVisible();
    expect(screen.queryByText(/everything you ordered together/)).not.toBeInTheDocument();
  });

  it("says so when the time to pay is over", async () => {
    mockApi({
      "GET /api/v1/orders/ord1": () => json({ ...DETAIL, payment_due: null }),
      "GET /api/v1/orders": () =>
        json({ items: [{ ...WAITING, payment_due: null }], next_cursor: null }),
    });

    const { unmount } = renderApp("/orders/ord1");
    expect(await screen.findByText(/This order can no longer be paid\./)).toBeVisible();
    expect(screen.queryByRole("button", { name: /^Pay/ })).not.toBeInTheDocument();
    unmount();

    renderApp("/orders");
    expect(await screen.findByText("View order")).toBeVisible();
    expect(screen.queryByText("Track order")).not.toBeInTheDocument();
  });

  it("explains when the payment service does not answer", async () => {
    mockApi({
      "GET /api/v1/orders/ord1": () => json(DETAIL),
      "POST /api/v1/orders/ord1/pay": () => problem(503, "payment_gateway_unavailable"),
    });

    renderApp("/orders/ord1");
    await userEvent.click(await screen.findByRole("button", { name: "Pay Rs. 7,100 now" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The payment service is not answering. Nothing has changed yet. Try again in a moment.",
    );
    expect(screen.getByRole("button", { name: "Pay Rs. 7,100 now" })).toBeEnabled();
  });
});
