/** The last day to send an order (ADR 0041): what the buyer is promised and what the seller sees. */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { json, mockApi, problem } from "./mockApi";
import { renderApp } from "./renderApp";

afterEach(() => {
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
  vi.useRealTimers();
});

const BUYER = {
  id: "u1",
  email: "sita@example.com",
  full_name: "Sita Buyer",
  role: "buyer",
  is_guest: false,
  seller_profile: null,
};
const SELLER = {
  ...BUYER,
  id: "s1",
  role: "seller",
  seller_profile: { business_name: "Patan Mart", verification_status: "verified" },
};
const KETTLE = {
  id: "oi1",
  product_slug: "kettle",
  name_en: "Electric Kettle",
  name_ne: null,
  image: null,
  variant_attributes: {},
  unit_price_paisa: 200000,
  quantity: 1,
  line_total_paisa: 200000,
};
const SOCKS = { ...KETTLE, id: "oi2", product_slug: "socks", name_en: "Wool socks" };

const ORDER = {
  id: "ord1",
  number: "CM-001001-1",
  checkout_id: "c1",
  placed_at: "2026-12-07T14:30:00Z",
  status: "PAID_HELD",
  payment_method: "esewa",
  seller_id: "s1",
  seller_name: "Patan Mart",
  item_count: 1,
  total_paisa: 200000,
  first_item: KETTLE,
  items: [KETTLE],
  subtotal_paisa: 200000,
  delivery_fee_paisa: 0,
  discount_paisa: 0,
  deposit_paisa: 0,
  earliest_date: "2026-12-08",
  latest_date: "2026-12-11",
  ship_by: "2026-12-10",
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
  events: [
    { status: "PAID_HELD", at: "2026-12-07T14:32:00Z", by: "system", reason: null },
    { status: "PLACED", at: "2026-12-07T14:30:00Z", by: "buyer", reason: null },
  ].reverse(),
  can_cancel: true,
  payment: null,
  refund: null,
  return_until: null,
  can_return: false,
  can_report: false,
  issues: [],
  cash_refund_paisa: 0,
  is_gift: false,
  gift_message: null,
  delivery_code_on_page: false,
};

function signedIn(user: object, routes: Record<string, (r: Request) => Response>) {
  document.cookie = "tcn_csrf=csrf-token-123; path=/";
  return mockApi({ "GET /api/v1/auth/me": () => json(user), ...routes });
}

/** 9 December in Nepal: the day before the last day to send. */
function pinClock(iso = "2026-12-09T06:00:00Z") {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(iso) });
}

describe("what the buyer is promised", () => {
  async function progressOf(order: object) {
    pinClock();
    signedIn(BUYER, { "GET /api/v1/orders/ord1": () => json({ ...ORDER, ...order }) });
    renderApp("/orders/ord1");
    return screen.findByRole("region", { name: "Order progress" });
  }

  it("names the last day to send, and that all the money comes back after it", async () => {
    expect(await progressOf({})).toHaveTextContent(
      "The seller has until Thu 10 Dec (24 Mangsir 2083 BS) to send it. " +
        "If they don't, the order is cancelled and you get all your money back.",
    );
  });

  it("says that a cash order without a deposit costs nothing", async () => {
    const cash = { status: "COD_PENDING", payment_method: "cod" };
    expect(await progressOf(cash)).toHaveTextContent(
      "If they don't, the order is cancelled and you pay nothing.",
    );
  });

  it("says that a deposit comes back", async () => {
    const cash = { status: "COD_PENDING", payment_method: "cod", deposit_paisa: 20000 };
    expect(await progressOf(cash)).toHaveTextContent(
      "If they don't, the order is cancelled and you get your deposit back.",
    );
  });

  it("says that a parcel that leaves on that day comes later, when it was promised by then", async () => {
    expect(await progressOf({ latest_date: "2026-12-10" })).toHaveTextContent(
      "to send it. If it leaves only then, it also comes later. If they don't",
    );
  });

  it("says no such thing when there is time for the road", async () => {
    expect(await progressOf({})).not.toHaveTextContent("it also comes later");
  });

  const TOMORROW = { earliest_date: "2026-12-09", latest_date: "2026-12-10" };

  it("has new days when the parcel has not left in time for the first ones", async () => {
    const late = { latest_date: "2026-12-09", ship_by: "2026-12-09", expected_now: TOMORROW };
    const progress = await progressOf(late);
    expect(progress).toHaveTextContent(/Now expected Wed 9 Dec.* to Thu 10 Dec/);
    expect(progress).toHaveTextContent("It has not left yet, so it comes later than planned.");
    expect(progress).not.toHaveTextContent("it also comes later");
  });

  it("doesn't say of a parcel that came back that it never left", async () => {
    const back = { status: "FAILED_DELIVERY", latest_date: "2026-12-09", expected_now: TOMORROW };
    const progress = await progressOf(back);
    expect(progress).toHaveTextContent(/Now expected Wed 9 Dec/);
    expect(progress).toHaveTextContent("It has to be sent again, so it comes later than planned.");
    expect(progress).not.toHaveTextContent("It has not left yet");
  });

  it("has new days when the parcel left too late", async () => {
    const sent = { status: "SHIPPED", latest_date: "2026-12-09", ship_by: null };
    const progress = await progressOf({ ...sent, expected_now: TOMORROW });
    expect(progress).toHaveTextContent(/Now expected Wed 9 Dec.*It left later than planned\./);
  });

  it("says when a late order comes after all", async () => {
    const day = { earliest_date: "2026-12-10", latest_date: "2026-12-10" };
    const progress = await progressOf({ latest_date: "2026-12-08", expected_now: day });
    expect(progress).toHaveTextContent(/This order is late.*Now expected Thu 10 Dec/);
  });

  it("says when a parcel that came back must be sent again", async () => {
    expect(await progressOf({ status: "FAILED_DELIVERY" })).toHaveTextContent(
      "The seller has until Thu 10 Dec (24 Mangsir 2083 BS) to send it again.",
    );
  });

  it.each([
    ["has left", { status: "SHIPPED", ship_by: null }],
    ["is past its last day", { ship_by: "2026-12-08" }],
  ])("says nothing about it once the order %s", async (_, order) => {
    expect(await progressOf(order)).not.toHaveTextContent("The seller has until");
  });
});

describe("why an order was closed", () => {
  const REFUND = { amount_paisa: 200000, method: "esewa", state: "sent" };

  async function noteOf(order: object, by: string, reason: string) {
    const status = "status" in order ? order.status : "REFUNDED";
    const events = [...ORDER.events, { status, at: "2026-12-10T18:20:00Z", by, reason }];
    const closed = { ...ORDER, status, can_cancel: false, ship_by: null, events, ...order };
    signedIn(BUYER, { "GET /api/v1/orders/ord1": () => json(closed) });
    renderApp("/orders/ord1");
    await screen.findByRole("heading", { name: "Order CM-001001-1" });
    return screen.getAllByRole("status")[0]!;
  }

  it("says that the seller was too late, before it says where the money is", async () => {
    expect(await noteOf({ refund: REFUND }, "system", "not_sent_in_time")).toHaveTextContent(
      "The seller did not send this order in time. " +
        "Rs. 2,000 was refunded to your eSewa account.",
    );
    expect(screen.getByText(/not sent in time/)).toBeInTheDocument(); // in the history
  });

  it("puts the seller's reason in words", async () => {
    expect(await noteOf({ refund: REFUND }, "seller", "out_of_stock")).toHaveTextContent(
      "The seller could not send this order: it is sold out. Rs. 2,000 was refunded",
    );
  });

  it("repeats what the seller wrote", async () => {
    const order = { status: "CANCELLED", payment_method: "cod" };
    expect(await noteOf(order, "seller", "Our shop is flooded.")).toHaveTextContent(
      "The seller could not send this order: Our shop is flooded. This order was cancelled",
    );
  });

  it("gives no reason that is the buyer's own", async () => {
    const note = await noteOf({ refund: REFUND }, "buyer", "ordered twice");
    expect(note).not.toHaveTextContent(/seller|ordered twice/);
  });
});

const ROW = {
  id: "ord1",
  number: "CM-001001-1",
  placed_at: "2026-12-07T14:30:00Z",
  status: "PAID_HELD",
  payment_method: "esewa",
  total_paisa: 200000,
  deliver_to_district: "Lalitpur",
  items: [KETTLE],
  can_ship: true,
  can_cancel: true,
  ship_by: "2026-12-14",
  delivery_attempts: 0,
};
const page = (...items: object[]) => json({ items, total: items.length, next_offset: null });

describe("what the seller sees", () => {
  async function rowOf(order: object) {
    pinClock();
    signedIn(SELLER, { "GET /api/v1/seller/orders": () => page({ ...ROW, ...order }) });
    renderApp("/seller/orders");
    return (await screen.findByRole("heading", { name: "Order CM-001001-1" })).closest("li")!;
  }

  it.each([
    ["2026-12-14", "Send by Mon 14 Dec"],
    ["2026-12-10", "Send by tomorrow"],
    ["2026-12-09", "Send it today, or it is cancelled at midnight"],
    ["2026-12-08", "The last day has passed. Send it now, before it is cancelled"],
  ])("says when an order must leave (last day %s)", async (ship_by, words) => {
    expect(await rowOf({ ship_by })).toHaveTextContent(words);
  });

  it("says nothing about an order from before this rule", async () => {
    expect(await rowOf({ ship_by: null })).not.toHaveTextContent(/Send by|last day/);
  });

  it("explains the order of the queue", async () => {
    signedIn(SELLER, {
      "GET /api/v1/seller/orders": () => page(ROW, { ...ROW, id: "ord2", number: "CM-2" }),
    });
    renderApp("/seller/orders");
    expect(await screen.findByText("The order that must leave first is at the top.")).toBeVisible();
  });

  it("counts on the overview what must leave today", async () => {
    signedIn(SELLER, {
      "GET /api/v1/seller/dashboard": () =>
        json({
          orders: {
            to_ship: 3,
            last_day: 2,
            failed_delivery: 0,
            on_the_way: 0,
            awaiting_payment: 0,
            returns_and_disputes: 0,
            completed: 0,
            cancelled_or_refunded: 0,
          },
          sales_days: 30,
          sales: [],
          sales_orders: 0,
          sales_gross_paisa: 0,
          top_products: [],
          listings: { all: 1, low_stock: 0, hidden: 0 },
          low_stock: [],
          restock_alerts: 0,
          record: { orders: 0, good: 0, late: 0, cancelled: 0, returned: 0, poorly_rated: 0 },
          record_from: 10,
        }),
    });
    renderApp("/seller");
    const queue = await screen.findByRole("region", { name: "Order queue" });
    expect(queue).toHaveTextContent("2 orders must be sent today, or they are cancelled.");
  });
});

describe("a seller who cannot send an order", () => {
  function open(order: object = {}, answer: () => Response = () => json({})) {
    let row: object = { ...ROW, ...order };
    const { requests } = signedIn(SELLER, {
      "GET /api/v1/seller/orders": () => page(row),
      "POST /api/v1/seller/orders/ord1/cancel": () => {
        const sent = answer();
        if (sent.ok) row = { ...row, status: "REFUNDED", can_ship: false, can_cancel: false };
        return sent.ok ? json(row) : sent;
      },
    });
    renderApp("/seller/orders");
    const sent = () => requests.find((r) => r.url.endsWith("/cancel"));
    return { user: userEvent.setup(), sent };
  }

  it("cancels it in two steps, and learns what that means first", async () => {
    const { user, sent } = open();
    await user.click(await screen.findByRole("button", { name: "I can't send this" }));

    const form = screen.getByRole("group", { name: "Why can't you send it?" }).closest("form")!;
    expect(form).toHaveTextContent("The buyer gets everything back and sees your reason.");
    expect(form).toHaveTextContent("It counts in the record that buyers see.");
    await user.click(within(form).getByRole("radio", { name: "Damaged" }));
    await user.click(within(form).getByRole("button", { name: "Cancel the order" }));

    expect(
      await screen.findByText("Order CM-001001-1 is cancelled. The buyer has been told."),
    ).toBeVisible();
    expect(await sent()!.json()).toEqual({ reason: "damaged", note: "", sold_out: [] });
    expect(sent()!.headers.get("Idempotency-Key")).toMatch(/^[0-9a-f-]{36}$/);
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "I can't send this" })).toBeNull(),
    );
  });

  it("names the only item by itself when it is sold out", async () => {
    const { user, sent } = open();
    await user.click(await screen.findByRole("button", { name: "I can't send this" }));
    await user.click(screen.getByRole("radio", { name: "Sold out" }));
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.getByText("Its stock becomes 0, so nobody else can order it.")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Cancel the order" }));
    await waitFor(() => expect(sent()).toBeDefined());
    expect(await sent()!.json()).toEqual({ reason: "out_of_stock", note: "", sold_out: ["oi1"] });
  });

  it("asks which item is sold out when there are several", async () => {
    const { user, sent } = open({ items: [KETTLE, SOCKS] });
    await user.click(await screen.findByRole("button", { name: "I can't send this" }));
    await user.click(screen.getByRole("radio", { name: "Sold out" }));
    await user.click(screen.getByRole("button", { name: "Cancel the order" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Choose what is sold out.");
    expect(sent()).toBeUndefined();

    await user.click(screen.getByRole("checkbox", { name: "Wool socks" }));
    await user.click(screen.getByRole("button", { name: "Cancel the order" }));
    await waitFor(() => expect(sent()).toBeDefined());
    expect(await sent()!.json()).toEqual({ reason: "out_of_stock", note: "", sold_out: ["oi2"] });
  });

  it("asks for a reason, and for words when it is another one", async () => {
    const { user, sent } = open();
    await user.click(await screen.findByRole("button", { name: "I can't send this" }));
    await user.click(screen.getByRole("button", { name: "Cancel the order" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Choose a reason.");

    await user.click(screen.getByRole("radio", { name: "Another reason" }));
    const note = screen.getByRole("textbox", { name: "What should the buyer know?" });
    await user.type(note, "Flood");
    await user.click(screen.getByRole("button", { name: "Cancel the order" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Write at least 10 characters.");
    expect(sent()).toBeUndefined();

    await user.type(note, "ed shop");
    await user.click(screen.getByRole("button", { name: "Cancel the order" }));
    await waitFor(() => expect(sent()).toBeDefined());
    expect(await sent()!.json()).toEqual({ reason: "other", note: "Flooded shop", sold_out: [] });
  });

  it("can change their mind", async () => {
    const { user, sent } = open();
    await user.click(await screen.findByRole("button", { name: "I can't send this" }));
    await user.click(screen.getByRole("button", { name: "Keep the order" }));
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.getByRole("button", { name: "Ship: hand to a rider" })).toBeVisible();
    expect(sent()).toBeUndefined();
  });

  it("keeps the form open when the order has just left", async () => {
    const { user } = open({}, () => problem(409, "illegal_transition"));
    await user.click(await screen.findByRole("button", { name: "I can't send this" }));
    await user.click(screen.getByRole("radio", { name: "Damaged" }));
    await user.click(screen.getByRole("button", { name: "Cancel the order" }));
    expect(await screen.findByText("This order can no longer be cancelled.")).toBeVisible();
    expect(screen.getByRole("radio", { name: "Damaged" })).toBeChecked();
  });

  it("can also end an order that came back too often to send again", async () => {
    open({ status: "FAILED_DELIVERY", can_ship: false, ship_by: null, delivery_attempts: 3 });
    const cannot = await screen.findByRole("button", { name: "I can't send this" });
    expect(within(cannot.closest("li")!).queryByRole("button", { name: "Send again" })).toBeNull();
  });
});

describe("messages about the last day", () => {
  it("names the day in the seller's reminder, and why an order ended", async () => {
    const note = (id: string, kind: string, ship_by: string | null = null) => ({
      id,
      kind,
      audience: "seller",
      order_id: `o-${id}`,
      order_number: `CM-${id}`,
      created_at: "2026-12-09T05:00:00Z",
      read: false,
      ship_by,
    });
    signedIn(SELLER, {
      "GET /api/v1/notifications": () =>
        json({
          items: [
            note("1", "seller.ship_reminder", "2026-12-10"),
            note("2", "seller.order_not_sent"),
            { ...note("3", "buyer.order_not_sent"), audience: "buyer" },
          ],
          total: 3,
          unread: 3,
          next_offset: null,
        }),
    });
    renderApp("/notifications");
    expect(
      await screen.findByText(
        "Send order CM-1 by Thu 10 Dec. After that day it is cancelled and the buyer refunded.",
      ),
    ).toBeVisible();
    expect(
      screen.getByText("Order CM-2 was not sent in time, so it is cancelled. Do not send it."),
    ).toBeVisible();
    expect(
      screen.getByText(
        "The seller could not send order CM-3, so it is cancelled. You get back all you paid.",
      ),
    ).toBeVisible();
  });
});
