import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { json, mockApi, problem } from "./mockApi";
import { renderApp } from "./renderApp";

afterEach(() => {
  vi.useRealTimers();
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

const MINUTE = 60_000;
const inMinutes = (n: number) => new Date(Date.now() + n * MINUTE).toISOString();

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

/** An order whose rider is at the door, on a demo that sends no SMS (ADR 0039). */
const AT_DOOR = {
  id: "ord1",
  number: "CM-001001-1",
  checkout_id: "c1",
  placed_at: "2026-12-07T14:30:00Z",
  status: "DELIVERED_AWAITING_OTP",
  payment_method: "cod",
  seller_id: "s1",
  seller_name: "Patan Mart",
  item_count: 1,
  first_item: ITEM,
  items: [ITEM],
  subtotal_paisa: 200000,
  delivery_fee_paisa: 0,
  discount_paisa: 0,
  deposit_paisa: 0,
  total_paisa: 200000,
  ships_from_district: "Kathmandu",
  earliest_date: "2026-12-08",
  latest_date: "2026-12-09",
  address: {
    recipient_name: "Sita Demo",
    phone: "9800000033",
    province: "Bagmati",
    district: "Lalitpur",
    municipality: "Lalitpur Metropolitan City",
    ward: 3,
    tole: "Pulchowk",
    landmark: "Behind the fire station",
    lat: null,
    lng: null,
    quality_flags: [],
  },
  events: [{ status: "PLACED", at: "2026-12-07T14:30:00Z", by: "buyer", reason: null }],
  can_cancel: false,
  is_gift: false,
  gift_message: null,
  delivery_code_on_page: true,
  delivery_code_expires_at: inMinutes(10),
};

const CODE = "POST /api/v1/orders/ord1/delivery-code";
const CHECK = "Open the parcel with the rider and check it first:";

/** A guest's page: nobody is signed in, the order belongs to this browser. */
function open(order: object, routes: Parameters<typeof mockApi>[0] = {}) {
  document.cookie = "tcn_csrf=csrf-token-123; path=/";
  const api = mockApi({
    "GET /api/v1/orders/ord1": () => json({ ...AT_DOOR, ...order }),
    ...routes,
  });
  renderApp("/orders/ord1");
  return api;
}

const asked = (requests: Request[]) => requests.filter((r) => r.url.endsWith("/delivery-code"));
const door = () => screen.findByRole("region", { name: "Your rider is at the door" });
const comeBackToTheTab = () => window.dispatchEvent(new Event("visibilitychange"));

describe("the delivery code on the order page", () => {
  it("is shown once the buyer, here a guest, asks for it", async () => {
    const { requests } = open(
      {},
      { [CODE]: () => json({ code: "048213", expires_at: AT_DOOR.delivery_code_expires_at }) },
    );
    const user = userEvent.setup();

    const panel = await door();
    expect(within(panel).getByText(CHECK)).toBeVisible();
    expect(within(panel).getByText("Then pay Rs. 2,000 in cash")).toBeVisible();
    expect(panel).not.toHaveTextContent("048213");
    expect(asked(requests)).toHaveLength(0); // never before the buyer asks
    await user.click(within(panel).getByRole("button", { name: "Show my code" }));

    expect(await within(panel).findByText("048213")).toBeVisible();
    expect(within(panel).getByText("0 4 8 2 1 3")).toBeInTheDocument(); // read digit by digit
    expect(within(panel).getByText(/^Works until \d{1,2}:\d{2}$/)).toBeVisible();
    expect(within(panel).getByText(CHECK)).toBeVisible();
    expect(within(panel).queryByRole("button", { name: "Show my code" })).toBeNull();
    expect(asked(requests)).toHaveLength(1);
  });

  it("goes away when the rider asks for a new one, which the buyer opens in turn", async () => {
    let expires = inMinutes(5);
    const codes = ["048213", "771904"];
    open(
      {},
      {
        "GET /api/v1/orders/ord1": () => json({ ...AT_DOOR, delivery_code_expires_at: expires }),
        [CODE]: () => json({ code: codes.shift(), expires_at: expires }),
      },
    );
    const user = userEvent.setup();
    const panel = await door();
    await user.click(within(panel).getByRole("button", { name: "Show my code" }));
    expect(await within(panel).findByText("048213")).toBeVisible();

    expires = inMinutes(10); // the rider pressed "Send the buyer a new code"
    comeBackToTheTab();

    const again = await within(panel).findByRole("button", { name: "Show my code" });
    expect(within(panel).queryByText("048213")).toBeNull();
    await user.click(again);
    expect(await within(panel).findByText("771904")).toBeVisible();
  });

  it("is not shown once it has expired", async () => {
    open({ delivery_code_expires_at: "2001-01-01T00:00:00Z" });

    const panel = await door();

    expect(within(panel).getByText(/This code has expired/)).toBeVisible();
    expect(within(panel).queryByRole("button", { name: "Show my code" })).toBeNull();
  });

  it("can be asked for again when it did not come", async () => {
    let calls = 0;
    open(
      {},
      {
        [CODE]: () =>
          ++calls === 1
            ? problem(500, "internal_error")
            : json({ code: "048213", expires_at: AT_DOOR.delivery_code_expires_at }),
      },
    );
    const user = userEvent.setup();
    const panel = await door();
    const show = within(panel).getByRole("button", { name: "Show my code" });

    await user.click(show);
    expect(await within(panel).findByRole("alert")).toHaveTextContent(
      "We could not get your code. Try again.",
    );
    await user.click(show);

    expect(await within(panel).findByText("048213")).toBeVisible();
    expect(within(panel).queryByRole("alert")).toBeNull();
  });

  it("stays on screen when the connection drops for a moment", async () => {
    let reads = 0;
    open(
      {},
      {
        "GET /api/v1/orders/ord1": () => {
          if (++reads > 1) throw new TypeError("Failed to fetch");
          return json(AT_DOOR);
        },
        [CODE]: () => json({ code: "048213", expires_at: AT_DOOR.delivery_code_expires_at }),
      },
    );
    const user = userEvent.setup();
    const panel = await door();
    await user.click(within(panel).getByRole("button", { name: "Show my code" }));
    expect(await within(panel).findByText("048213")).toBeVisible();

    comeBackToTheTab();

    await waitFor(() => expect(reads).toBeGreaterThan(1));
    await new Promise((resolve) => setTimeout(resolve, 50)); // the failure has reached the page
    expect(screen.getByText("048213")).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("is passed on to whoever gets the gift", async () => {
    open({ is_gift: true });

    const panel = await door();

    expect(
      within(panel).getByText(
        "If everything is right, send Sita Demo your 6-digit code to give to the rider.",
      ),
    ).toBeVisible();
    expect(
      within(panel).getByText("Sita Demo opens the parcel with the rider and checks it first:"),
    ).toBeVisible();
    expect(within(panel).queryByText(CHECK)).toBeNull();
  });

  it("is announced while the order is on its way, and turns up by itself", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let status = "SHIPPED";
    open({}, { "GET /api/v1/orders/ord1": () => json({ ...AT_DOOR, status }) });
    const progress = await screen.findByRole("region", { name: "Order progress" });
    expect(
      within(progress).getByText("When the rider arrives, your code appears on this page."),
    ).toBeVisible();

    status = "DELIVERED_AWAITING_OTP";
    await vi.advanceTimersByTimeAsync(30_000);

    expect(await door()).toBeVisible();
  });
});

describe("where codes go out by SMS", () => {
  it("the page says so and has nothing to open", async () => {
    open({ delivery_code_on_page: false });

    const panel = await door();

    expect(
      within(panel).getByText(
        "If everything is right, give them the 6-digit code we sent to your phone.",
      ),
    ).toBeVisible();
    expect(within(panel).queryByRole("button", { name: "Show my code" })).toBeNull();
  });

  it("an order on its way neither promises a code here nor asks the server again and again", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { requests } = open({ delivery_code_on_page: false, status: "SHIPPED" });
    await screen.findByRole("region", { name: "Order progress" });
    expect(screen.queryByText(/your code appears on this page/)).toBeNull();

    await vi.advanceTimersByTimeAsync(5 * MINUTE);

    const reads = requests.filter((r) => r.url.endsWith("/orders/ord1"));
    await waitFor(() => expect(reads).toHaveLength(1));
  });
});
