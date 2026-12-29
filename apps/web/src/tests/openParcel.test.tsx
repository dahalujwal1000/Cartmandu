import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { json, mockApi, problem } from "./mockApi";
import { renderApp } from "./renderApp";

afterEach(() => {
  vi.useRealTimers();
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

const ADDRESS = {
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
};
const ITEM = {
  id: "oi1",
  offer_id: "of1",
  product_slug: "shoe",
  name_en: "Running Shoe",
  name_ne: null,
  image: null,
  unit_price_paisa: 200000,
  variant_attributes: { size: "EU 41" },
  quantity: 2,
  line_total_paisa: 400000,
};
/** The rider is with the buyer; no SMS is sent, so the code opens on this page (ADR 0039). */
const ORDER = {
  id: "ord1",
  number: "CM-001001-1",
  checkout_id: "c1",
  placed_at: "2026-12-07T14:30:00Z",
  status: "DELIVERED_AWAITING_OTP",
  payment_method: "cod",
  seller_id: "s1",
  seller_name: "Patan Mart",
  item_count: 2,
  first_item: ITEM,
  items: [ITEM],
  subtotal_paisa: 400000,
  delivery_fee_paisa: 0,
  discount_paisa: 0,
  deposit_paisa: 0,
  total_paisa: 400000,
  ships_from_district: "Kathmandu",
  earliest_date: "2099-12-08",
  latest_date: "2099-12-09",
  address: ADDRESS,
  events: [{ status: "PLACED", at: "2026-12-07T14:30:00Z", by: "buyer", reason: null }],
  can_cancel: false,
  is_gift: false,
  gift_message: null,
  delivery_code_on_page: true,
  delivery_code_expires_at: new Date(Date.now() + 600_000).toISOString(),
  door_problem: null,
};
const WRONG_ITEM = {
  problem: "wrong_item",
  note: "These are sandals",
  at: "2026-12-08T09:00:00Z",
  given_back: false,
};
const SAY = "POST /api/v1/orders/ord1/door-problem";
const TAKE_BACK = "DELETE /api/v1/orders/ord1/door-problem";

type Routes = Parameters<typeof mockApi>[0];

function openOrder(order: object, routes: Routes = {}) {
  document.cookie = "tcn_csrf=csrf-token-123; path=/";
  const api = mockApi({
    "GET /api/v1/orders/ord1": () => json({ ...ORDER, ...order }),
    ...routes,
  });
  renderApp("/orders/ord1");
  return api;
}

const atTheDoor = () => screen.findByRole("region", { name: "Your rider is at the door" });

describe("opening the parcel with the rider", () => {
  it("lists what has to be in it before the code is shown", async () => {
    openOrder({});

    const list = within(await atTheDoor()).getByRole("list");

    expect(list).toHaveTextContent("Running Shoe");
    expect(list).toHaveTextContent("Size: EU 41");
    expect(list).toHaveTextContent("× 2");
  });

  it("stops the code once the buyer says what is wrong", async () => {
    let order: object = ORDER;
    const { requests } = openOrder(
      {},
      {
        "GET /api/v1/orders/ord1": () => json(order),
        [SAY]: () => {
          order = { ...ORDER, door_problem: WRONG_ITEM };
          return json(order);
        },
      },
    );
    const user = userEvent.setup();
    const panel = await atTheDoor();
    await user.click(within(panel).getByRole("button", { name: "Something is wrong" }));
    await user.click(within(panel).getByRole("radio", { name: "Wrong item" }));
    await user.type(
      within(panel).getByLabelText("What do you see? (optional)"),
      "These are sandals",
    );
    await user.click(within(panel).getByRole("button", { name: "Give the parcel back" }));

    const back = await screen.findByRole("region", { name: "Give the parcel back to the rider" });
    expect(within(back).getByText(/You said: Wrong item\./)).toBeVisible();
    expect(within(back).getByText(/Don't pay the rider\./)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Show my code" })).toBeNull();
    const sent = requests.find((r) => r.url.endsWith("/door-problem"))!;
    expect(await sent.json()).toEqual({ problem: "wrong_item", note: "These are sandals" });
  });

  it("asks what is wrong before anything is sent", async () => {
    const { requests } = openOrder({});
    const user = userEvent.setup();
    const panel = await atTheDoor();
    await user.click(within(panel).getByRole("button", { name: "Something is wrong" }));

    await user.click(within(panel).getByRole("button", { name: "Give the parcel back" }));

    expect(within(panel).getByRole("alert")).toHaveTextContent("Choose what went wrong.");
    expect(requests.filter((r) => r.url.endsWith("/door-problem"))).toHaveLength(0);
  });

  it("lets the buyer say that it is fine after all", async () => {
    let order: object = { ...ORDER, payment_method: "esewa", door_problem: WRONG_ITEM };
    openOrder(
      {},
      {
        "GET /api/v1/orders/ord1": () => json(order),
        [TAKE_BACK]: () => {
          order = { ...ORDER, payment_method: "esewa" };
          return json(order);
        },
      },
    );
    const user = userEvent.setup();
    const back = await screen.findByRole("region", { name: "Give the parcel back to the rider" });
    expect(within(back).getByText(/Cartmandu still holds your money\./)).toBeVisible();

    await user.click(within(back).getByRole("button", { name: "It is fine after all" }));

    expect(await screen.findByRole("button", { name: "Show my code" })).toBeVisible();
  });

  it("says so when the rider has already left", async () => {
    openOrder({}, { [SAY]: () => problem(409, "not_at_the_door") });
    const user = userEvent.setup();
    const panel = await atTheDoor();
    await user.click(within(panel).getByRole("button", { name: "Something is wrong" }));
    await user.click(within(panel).getByRole("radio", { name: "Items missing" }));

    await user.click(within(panel).getByRole("button", { name: "Give the parcel back" }));

    expect(await within(panel).findByRole("alert")).toHaveTextContent(
      "This is only possible while the parcel is being handed over.",
    );
  });

  it("explains afterwards why the parcel went back and what comes next", async () => {
    openOrder({
      status: "FAILED_DELIVERY",
      door_problem: { ...WRONG_ITEM, given_back: true },
      ship_by: "2099-12-11",
      events: [
        ...ORDER.events,
        {
          status: "FAILED_DELIVERY",
          at: "2026-12-08T09:05:00Z",
          by: "rider",
          reason: "problem_found: wrong_item",
        },
      ],
    });

    const progress = await screen.findByRole("region", { name: "Order progress" });

    expect(within(progress).getByText("You gave the parcel back: Wrong item.")).toBeVisible();
    expect(within(progress).getByText(/The seller has until .* to send it again\./)).toBeVisible();
    expect(screen.getByText(/the parcel was not right: Wrong item/)).toBeVisible();
  });
});

const TASK = {
  id: "t1",
  order_id: "ord1",
  order_number: "CM-001001-1",
  attempt_no: 1,
  status: "arrived",
  payment_method: "cod",
  cod_to_collect_paisa: 400000,
  address: ADDRESS,
  items: [{ name_en: "Running Shoe", name_ne: null, variant_attributes: {}, quantity: 2 }],
  ships_from_district: "Kathmandu",
  otp: {
    status: "issued",
    expires_at: new Date(Date.now() + 600_000).toISOString(),
    attempts_left: 5,
    reissues_left: 3,
    on_order_page: true,
  },
  problem: null,
  problem_note: null,
};

function signIn(role: string, routes: Routes) {
  document.cookie = "tcn_csrf=csrf-token-123; path=/";
  const user = { id: "u1", email: `${role}@example.com`, full_name: "Demo", is_guest: false };
  return mockApi({
    "GET /api/v1/auth/me": () => json({ ...user, role, seller_profile: null }),
    ...routes,
  });
}

describe("the rider while the parcel is opened", () => {
  it("lets the buyer look first, and learns by itself that something is wrong", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let task: object = TASK;
    const { requests } = signIn("rider", {
      "GET /api/v1/rider/tasks/t1": () => json(task),
      "GET /api/v1/rider/tasks": () => json({ items: [task] }),
      "POST /api/v1/rider/tasks/t1/failed": () => {
        task = { ...task, status: "failed" };
        return json(task);
      },
    });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderApp("/rider/tasks/t1");
    expect(
      await screen.findByText("First let the buyer open the parcel and check it."),
    ).toBeVisible();
    expect(screen.getByText("Collect Rs. 4,000 in cash")).toBeVisible();

    task = { ...TASK, problem: "wrong_item", problem_note: "These are sandals" };
    await vi.advanceTimersByTimeAsync(5_000);

    const notice = await screen.findByRole("region", { name: "Take the parcel back" });
    expect(within(notice).getByText("Wrong item")).toBeVisible();
    expect(within(notice).getByText("“These are sandals”")).toBeVisible();
    expect(within(notice).getByText("Collect no cash.")).toBeVisible();
    expect(screen.queryByText("Collect Rs. 4,000 in cash")).toBeNull();
    expect(screen.queryByLabelText("Buyer's 6-digit code")).toBeNull();
    expect(screen.queryByRole("button", { name: "Could not deliver" })).toBeNull();

    await user.click(within(notice).getByRole("button", { name: "I have the parcel back" }));

    await waitFor(() =>
      expect(screen.getByText("Recorded. The seller can send it again.")).toBeVisible(),
    );
    expect(screen.queryByText("Collect Rs. 4,000 in cash")).toBeNull();
    const sent = requests.find((r) => r.url.endsWith("/failed"))!;
    expect(await sent.json()).toEqual({ reason: "problem_found", note: null });
  });

  it("says in the list that a wrong parcel goes back, not that cash is due", async () => {
    signIn("rider", {
      "GET /api/v1/rider/tasks": () => json({ items: [{ ...TASK, problem: "wrong_item" }] }),
    });
    renderApp("/rider");
    expect(await screen.findByText("Take the parcel back")).toBeVisible();
    expect(screen.queryByText("Collect Rs. 4,000 in cash")).toBeNull();
  });

  it("can record it for a buyer who cannot open the order page", async () => {
    const { requests } = signIn("rider", {
      "GET /api/v1/rider/tasks/t1": () => json(TASK),
      "GET /api/v1/rider/tasks": () => json({ items: [TASK] }),
      "POST /api/v1/rider/tasks/t1/failed": () => json({ ...TASK, status: "failed" }),
    });
    const user = userEvent.setup();
    renderApp("/rider/tasks/t1");
    await user.click(await screen.findByRole("button", { name: "Could not deliver" }));
    await user.click(screen.getByLabelText("Something is wrong with the parcel"));

    await user.selectOptions(screen.getByLabelText("What is wrong?"), "It arrived damaged");
    await user.click(screen.getByRole("button", { name: "Record" }));

    await waitFor(() => expect(requests.some((r) => r.url.endsWith("/failed"))).toBe(true));
    const sent = requests.find((r) => r.url.endsWith("/failed"))!;
    expect(await sent.json()).toEqual({ reason: "problem_found", note: null, problem: "damaged" });
  });

  it("cannot say that a parcel is wrong before anyone has opened it", async () => {
    signIn("rider", { "GET /api/v1/rider/tasks/t1": () => json({ ...TASK, status: "assigned" }) });
    const user = userEvent.setup();
    renderApp("/rider/tasks/t1");
    await user.click(await screen.findByRole("button", { name: "Could not deliver" }));
    expect(screen.getByLabelText("Buyer not home")).toBeVisible();
    expect(screen.queryByLabelText("Something is wrong with the parcel")).toBeNull();
  });
});

describe("the seller whose parcel came back", () => {
  it("reads what was wrong, in the buyer's words", async () => {
    signIn("seller", {
      "GET /api/v1/seller/orders": () =>
        json({
          items: [
            {
              id: "ord1",
              number: "CM-001001-1",
              placed_at: ORDER.placed_at,
              status: "FAILED_DELIVERY",
              payment_method: "cod",
              total_paisa: 400000,
              deliver_to_district: "Lalitpur",
              items: [ITEM],
              can_ship: true,
              can_cancel: true,
              delivery_attempts: 1,
              door_problem: { ...WRONG_ITEM, given_back: true },
            },
          ],
          total: 1,
          next_offset: null,
        }),
    });

    renderApp("/seller/orders");

    const row = (await screen.findByRole("heading", { name: "Order CM-001001-1" })).closest("li")!;
    expect(row).toHaveTextContent("The buyer opened the parcel and gave it back: Wrong item");
    expect(row).toHaveTextContent("“These are sandals”");
  });
});
