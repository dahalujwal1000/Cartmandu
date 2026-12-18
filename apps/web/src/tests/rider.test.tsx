import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { json, mockApi, problem } from "./mockApi";
import { renderApp } from "./renderApp";

afterEach(() => {
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

const RIDER = {
  id: "r1",
  email: "rider1@example.com",
  full_name: "Demo Rider One",
  role: "rider",
  is_guest: false,
  seller_profile: null,
};

const SELLER = {
  ...RIDER,
  id: "s1",
  email: "sa@example.com",
  full_name: "Patan Mart",
  role: "seller",
};

const TASK = {
  id: "t1",
  order_id: "o1",
  order_number: "CM-001001-1",
  attempt_no: 1,
  status: "assigned",
  payment_method: "cod",
  cod_to_collect_paisa: 210000,
  address: {
    recipient_name: "Sita Demo",
    phone: "9800000033",
    province: "Bagmati",
    district: "Kathmandu",
    municipality: "Kathmandu Metropolitan City",
    ward: 4,
    tole: "Maharajgunj",
    landmark: "Opposite the hospital gate",
    lat: null,
    lng: null,
    quality_flags: [],
  },
  items: [{ name_en: "Electric Kettle", name_ne: null, quantity: 1 }],
  ships_from_district: "Kathmandu",
  otp: null,
};

const ARRIVED = {
  ...TASK,
  status: "arrived",
  otp: {
    status: "issued",
    expires_at: new Date(Date.now() + 600000).toISOString(),
    attempts_left: 5,
    reissues_left: 3,
  },
};

function asRider(extra: Parameters<typeof mockApi>[0] = {}) {
  document.cookie = "tcn_csrf=csrf-token-123; path=/";
  return mockApi({ "GET /api/v1/auth/me": () => json(RIDER), ...extra });
}

describe("rider", () => {
  it("lists deliveries with the landmark and the cash to collect", async () => {
    asRider({ "GET /api/v1/rider/tasks": () => json({ items: [TASK] }) });

    renderApp("/rider");

    const link = await screen.findByRole("link", {
      name: "Maharajgunj, Kathmandu Metropolitan City",
    });
    expect(link).toHaveAttribute("href", "/rider/tasks/t1");
    expect(screen.getByText("Landmark: Opposite the hospital gate")).toBeInTheDocument();
    expect(screen.getByText("Collect Rs. 2,100 in cash")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Deliveries" })).toHaveAttribute("href", "/rider");
  });

  it("marks arrival, then needs the code and the cash tick", async () => {
    let task: object = TASK;
    const { requests } = asRider({
      "GET /api/v1/rider/tasks/t1": () => json(task),
      "GET /api/v1/rider/tasks": () => json({ items: [task] }),
      "POST /api/v1/rider/tasks/t1/arrived": () => {
        task = ARRIVED;
        return json(ARRIVED);
      },
      "POST /api/v1/rider/tasks/t1/verify-otp": async (request) => {
        const body = (await request.json()) as { code: string };
        if (body.code !== "123456") {
          task = { ...ARRIVED, otp: { ...ARRIVED.otp, attempts_left: 4 } };
          return problem(400, "otp_incorrect");
        }
        task = { ...ARRIVED, status: "delivered" };
        return json(task);
      },
    });
    const user = userEvent.setup();

    renderApp("/rider/tasks/t1");
    await user.click(await screen.findByRole("button", { name: "I have arrived" }));

    const code = await screen.findByLabelText("Buyer's 6-digit code");
    const confirm = screen.getByRole("button", { name: "Confirm delivery" });
    await user.type(code, "654321");
    expect(confirm).toBeDisabled(); // cash not ticked yet
    await user.click(screen.getByLabelText("I collected Rs. 2,100 in cash"));
    await user.click(confirm);

    expect(await screen.findByText("That code is not right.")).toBeInTheDocument();
    expect(await screen.findByText("4 attempts left")).toBeInTheDocument();
    expect(code).toHaveValue("");

    await user.type(code, "123456");
    await user.click(confirm);

    expect(await screen.findByText("Delivered. Thank you!")).toBeInTheDocument();
    const verify = requests.filter((r) => r.url.endsWith("/verify-otp")).at(-1)!;
    expect(await verify.json()).toEqual({ code: "123456", cash_collected: true });
  });

  it("flags an expired delivery code", async () => {
    asRider({
      "GET /api/v1/rider/tasks/t1": () =>
        json({ ...ARRIVED, otp: { ...ARRIVED.otp, expires_at: "2001-01-01T00:00:00Z" } }),
    });
    renderApp("/rider/tasks/t1");
    expect(await screen.findByText("Code expired")).toBeVisible();
    expect(screen.getByLabelText("Buyer's 6-digit code")).toBeDisabled();
    expect(screen.getByRole("button", { name: /Send the buyer a new code/ })).toHaveClass(
      "btn-primary",
    );
  });
  it("only accepts digits in the code box", async () => {
    asRider({
      "GET /api/v1/rider/tasks/t1": () =>
        json({ ...ARRIVED, payment_method: "esewa", cod_to_collect_paisa: 0 }),
    });
    const user = userEvent.setup();

    renderApp("/rider/tasks/t1");
    const code = await screen.findByLabelText("Buyer's 6-digit code");
    await user.type(code, "12ab34-56789");

    expect(code).toHaveValue("123456");
    await user.clear(code);
    await user.paste("०१२ ३४५");
    expect(code).toHaveValue("012345");
    expect(screen.getByText("Paid online: collect nothing")).toBeInTheDocument();
    expect(screen.queryByLabelText(/collected/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirm delivery" })).toBeEnabled();
  });

  it("records why a parcel could not be delivered", async () => {
    const { requests } = asRider({
      "GET /api/v1/rider/tasks/t1": () => json(TASK),
      "GET /api/v1/rider/tasks": () => json({ items: [] }),
      "POST /api/v1/rider/tasks/t1/failed": () => json({ ...TASK, status: "failed" }),
    });
    const user = userEvent.setup();

    renderApp("/rider/tasks/t1");
    await user.click(await screen.findByRole("button", { name: "Could not deliver" }));
    await user.click(screen.getByLabelText("Wrong or unclear address"));
    await user.type(screen.getByLabelText("Note (optional)"), "No such tole");
    await user.click(screen.getByRole("button", { name: "Record" }));

    expect(await screen.findByText("Recorded. The seller can send it again.")).toBeInTheDocument();
    const post = requests.find((r) => r.url.endsWith("/failed"))!;
    expect(await post.json()).toEqual({ reason: "wrong_address", note: "No such tole" });
  });

  it("keeps buyers out of the rider screens", async () => {
    document.cookie = "tcn_csrf=csrf-token-123; path=/";
    mockApi({ "GET /api/v1/auth/me": () => json({ ...RIDER, role: "buyer" }) });

    renderApp("/rider");

    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });
});

describe("seller orders", () => {
  const ORDER = {
    id: "o1",
    number: "CM-001001-1",
    placed_at: "2026-12-07T14:30:00Z",
    status: "COD_PENDING",
    payment_method: "cod",
    total_paisa: 210000,
    deliver_to_district: "Kathmandu",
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
    can_ship: true,
    delivery_attempts: 0,
  };

  it("filters the seller's order list from an overview link and lets them clear the filter", async () => {
    document.cookie = "tcn_csrf=csrf-token-123; path=/";
    const statuses = [
      "COD_PENDING",
      "PAID_HELD",
      "SHIPPED",
      "DELIVERED_AWAITING_OTP",
      "PLACED",
      "PAYMENT_PENDING",
      "FAILED_DELIVERY",
      "COMPLETED",
    ];
    mockApi({
      "GET /api/v1/auth/me": () => json(SELLER),
      "GET /api/v1/seller/orders": () =>
        json({
          items: statuses.map((status, i) => ({
            ...ORDER,
            id: String(i),
            number: "CM-" + i,
            status,
          })),
        }),
    });
    const user = userEvent.setup();
    renderApp("/seller/orders?view=to_ship");
    await screen.findByRole("heading", { name: "Order CM-0" });
    const numbers = () =>
      screen.getAllByRole("heading", { name: /Order CM-/ }).map((node) => node.textContent);
    expect(numbers()).toEqual(["Order CM-0", "Order CM-1"]);
    const filter = screen.getByRole("combobox", { name: "Filter orders" });
    await user.selectOptions(filter, "on_the_way");
    expect(numbers()).toEqual(["Order CM-2", "Order CM-3"]);
    await user.selectOptions(filter, "awaiting_payment");
    expect(numbers()).toEqual(["Order CM-4", "Order CM-5"]);
    await user.selectOptions(filter, "failed_delivery");
    expect(numbers()).toEqual(["Order CM-6"]);
    await user.selectOptions(filter, "");
    expect(numbers()).toHaveLength(statuses.length);
  });

  it("ships an order with a fresh request key", async () => {
    let order: object = ORDER;
    document.cookie = "tcn_csrf=csrf-token-123; path=/";
    const { requests } = mockApi({
      "GET /api/v1/auth/me": () => json(SELLER),
      "GET /api/v1/seller/orders": () => json({ items: [order] }),
      "POST /api/v1/seller/orders/o1/ship": () => {
        order = { ...ORDER, status: "SHIPPED", can_ship: false, delivery_attempts: 1 };
        return json(order);
      },
    });
    const user = userEvent.setup();

    renderApp("/seller/orders");
    const row = (await screen.findByRole("heading", { name: "Order CM-001001-1" })).closest("li")!;
    await user.click(within(row).getByRole("button", { name: "Ship: hand to a rider" }));

    expect(await within(row).findByText("On the way")).toBeInTheDocument();
    expect(within(row).queryByRole("button")).not.toBeInTheDocument();
    const post = requests.find((r) => r.url.endsWith("/ship"))!;
    expect(post.headers.get("Idempotency-Key")).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("says when no rider is free", async () => {
    document.cookie = "tcn_csrf=csrf-token-123; path=/";
    mockApi({
      "GET /api/v1/auth/me": () => json(SELLER),
      "GET /api/v1/seller/orders": () => json({ items: [ORDER] }),
      "POST /api/v1/seller/orders/o1/ship": () => problem(409, "no_rider_available"),
    });
    const user = userEvent.setup();

    renderApp("/seller/orders");
    await user.click(await screen.findByRole("button", { name: "Ship: hand to a rider" }));

    await waitFor(() =>
      expect(
        screen.getByText("No rider is available right now. Try again later."),
      ).toBeInTheDocument(),
    );
  });
});
