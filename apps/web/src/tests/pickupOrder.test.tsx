import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { json, mockApi } from "./mockApi";
import { renderApp } from "./renderApp";

afterEach(() => {
  vi.restoreAllMocks();
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

const ITEM = {
  id: "oi1",
  offer_id: "of1",
  product_slug: "kettle",
  name_en: "Electric Kettle",
  name_ne: null,
  image: null,
  unit_price_paisa: 200000,
  variant_attributes: {},
  quantity: 1,
  line_total_paisa: 200000,
};

const COUNTER = {
  id: "p1",
  name: "New Road counter",
  district: "Kathmandu",
  address: "New Road 5",
  opening_hours: "10-18",
  phone: "9800000101",
};

const SUMMARY = {
  id: "ord1",
  number: "CM-001001-1",
  checkout_id: "c1",
  placed_at: "2099-01-01T04:00:00Z",
  status: "SHIPPED",
  payment_method: "cod",
  seller_id: "s1",
  seller_name: "Patan Mart",
  item_count: 1,
  first_item: ITEM,
  total_paisa: 200000,
  pickup: true,
};

const HISTORY = ["PLACED", "COD_PENDING", "SHIPPED", "DELIVERED_AWAITING_OTP"];
const until = (status: string) =>
  HISTORY.slice(0, HISTORY.indexOf(status) + 1).map((one) => ({
    status: one,
    at: "2099-01-01T04:00:00Z",
    by: "system",
    reason: null,
  }));

const detail = (status: string, more: object = {}) => ({
  ...SUMMARY,
  status,
  items: [ITEM],
  subtotal_paisa: 200000,
  delivery_fee_paisa: 0,
  discount_paisa: 0,
  deposit_paisa: 0,
  ships_from_district: "Kathmandu",
  earliest_date: "2099-01-03",
  latest_date: "2099-01-05",
  address: {
    recipient_name: "Sita Demo",
    phone: "9800000033",
    province: "Bagmati",
    district: "Lalitpur",
    municipality: "Lalitpur Metropolitan City",
    ward: 3,
    tole: "Pulchowk",
    landmark: null,
    lat: null,
    lng: null,
    quality_flags: [],
    pickup_point: COUNTER,
  },
  events: until(status),
  can_cancel: false,
  is_gift: false,
  gift_message: null,
  delivery_code_on_page: true,
  delivery_code_expires_at: "2099-01-01T08:00:00Z",
  ...more,
});

function open(order: object) {
  document.cookie = "tcn_csrf=csrf-token-123; path=/";
  mockApi({ "GET /api/v1/orders/ord1": () => json(order) });
  renderApp("/orders/ord1");
}

/** The page itself: header and footer speak of the shop in general. */
const page = () => screen.getByRole("main");
const nobodyComesToTheDoor = () =>
  expect(page()).not.toHaveTextContent(/rider|\bdoor|pay on delivery/i);

describe("an order that the buyer collects (ADR 0035)", () => {
  it("says on its way when it is at the counter, and that the buyer pays there", async () => {
    open(detail("SHIPPED"));

    const progress = await screen.findByRole("region", { name: "Order progress" });
    expect(progress).toHaveTextContent("Ready for collection");
    expect(progress).toHaveTextContent("Expected at the counter");
    expect(progress).toHaveTextContent("Pay Rs. 2,000 in cash when you collect it.");
    expect(progress).toHaveTextContent("When the parcel is at the counter, your code appears");
    expect(screen.getByText("Confirmed · pay when you collect")).toBeVisible();
    nobodyComesToTheDoor();
  });

  it("leads with the counter, and says that nothing goes to the address", async () => {
    open(detail("SHIPPED"));

    const nothing = await screen.findByText("Nothing is brought to this address.");
    expect(nothing.closest("section")).toHaveTextContent(
      /Collect from.*New Road counter.*Open 10-18.*Sita Demo/,
    );
    expect(screen.queryByRole("heading", { name: "Delivering to" })).toBeNull();
  });

  it("at the counter: where it is, how to check it, what to pay", async () => {
    open(detail("DELIVERED_AWAITING_OTP"));

    const panel = await screen.findByRole("region", {
      name: "Your parcel is ready for collection",
    });
    expect(panel).toHaveTextContent(/New Road counter.*Open 10-18/);
    expect(panel).toHaveTextContent("Open the parcel at the counter and check it first:");
    expect(panel).toHaveTextContent("Then pay Rs. 2,000 in cash");
    expect(within(panel).getByRole("button", { name: "Show my code" })).toBeVisible();
    nobodyComesToTheDoor();
    await userEvent.click(within(panel).getByRole("button", { name: "Something is wrong" }));
    expect(panel).toHaveTextContent("the parcel goes back to the seller");
    nobodyComesToTheDoor();
  });

  it("a parcel that is not right goes back at the counter", async () => {
    open(detail("DELIVERED_AWAITING_OTP", { door_problem: { problem: "damaged" } }));

    const panel = await screen.findByRole("region", {
      name: "Give the parcel back at the counter",
    });
    expect(panel).toHaveTextContent("Don't pay at the counter.");
    nobodyComesToTheDoor();
  });

  it("asks at the counter for a new code, also for a gift", async () => {
    open(
      detail("DELIVERED_AWAITING_OTP", {
        is_gift: true,
        delivery_code_expires_at: "2026-01-01T00:00:00Z",
      }),
    );

    expect(await screen.findByText(/Ask at the counter for a new one/)).toBeVisible();
    expect(screen.getByText(/^Sita Demo opens the parcel at the counter/)).toBeVisible();
    nobodyComesToTheDoor();
  });

  it("is ready for collection in the list", async () => {
    mockApi({
      "GET /api/v1/orders": () =>
        json({ items: [{ ...SUMMARY, status: "DELIVERED_AWAITING_OTP" }], next_cursor: null }),
    });
    renderApp("/orders");

    expect(await screen.findByText("Ready for collection")).toBeVisible();
    expect(page()).not.toHaveTextContent(/rider/i);
  });

  it("is ready for collection for whoever finds it by its number", async () => {
    const found = detail("DELIVERED_AWAITING_OTP");
    mockApi({ "POST /api/v1/orders/lookup": () => json(found) });
    renderApp("/track");
    await userEvent.type(await screen.findByLabelText("Order number"), "CM-001001-1");
    await userEvent.type(screen.getByLabelText("Mobile number"), "9800000033");
    await userEvent.click(screen.getByRole("button", { name: "Find my order" }));

    const order = await screen.findByRole("region", { name: "Order CM-001001-1" });
    expect(order).toHaveTextContent("The parcel is there. The delivery code is not shown here");
    expect(within(order).getAllByText("Ready for collection").length).toBeGreaterThan(1);
    nobodyComesToTheDoor();
  });

  it("a rider still comes to the door when it is brought", async () => {
    const order = detail("DELIVERED_AWAITING_OTP", { pickup: false });
    open({ ...order, address: { ...order.address, pickup_point: null } });

    expect(await screen.findByRole("region", { name: "Your rider is at the door" })).toBeVisible();
    expect(screen.getAllByText("Rider at your door").length).toBeGreaterThan(0);
    expect(screen.getByRole("heading", { name: "Delivering to" })).toBeVisible();
    expect(page()).not.toHaveTextContent(/counter|collect/i);
  });
});

describe("after ordering", () => {
  const list = (...orders: object[]) => ({
    "GET /api/v1/orders": () => json({ items: orders, next_cursor: null }),
  });

  it("says what happens at the counter, not at the door", async () => {
    mockApi(list(SUMMARY));
    renderApp("/orders?placed=CM-001001&method=cod");

    expect(await screen.findByText("Pay in cash when you collect it.")).toBeVisible();
    expect(screen.getByText(/^We tell you when the parcel is at the counter/)).toBeVisible();
    nobodyComesToTheDoor();
  });

  it("gives the number of each parcel, which can be tracked, and copies it", async () => {
    const user = userEvent.setup();
    const copy = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    const second = { ...SUMMARY, id: "ord2", number: "CM-001001-2" };
    mockApi(list(SUMMARY, second, { ...SUMMARY, id: "old", number: "CM-000900-1" }));
    renderApp("/orders?placed=CM-001001&method=cod");

    const placed = (await screen.findByText("Your order numbers")).closest<HTMLElement>(
      '[role="status"]',
    )!;
    expect(placed).toHaveTextContent(/CM-001001-1.*CM-001001-2/);
    expect(placed).not.toHaveTextContent("CM-000900-1");
    await user.click(within(placed).getByRole("button", { name: "Copy CM-001001-2" }));
    expect(copy).toHaveBeenCalledWith("CM-001001-2");
    expect(await within(placed).findByText("Order number copied")).toBeVisible();
  });
});
