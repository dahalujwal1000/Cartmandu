import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import i18n from "../i18n";
import { json, mockApi, problem } from "./mockApi";
import { renderApp } from "./renderApp";

afterEach(async () => {
  await i18n.changeLanguage("en");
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
  items: [{ name_en: "Electric Kettle", name_ne: null, variant_attributes: {}, quantity: 1 }],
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
    expect(screen.getByRole("link", { name: "Cartmandu Deliveries" })).toHaveAttribute(
      "href",
      "/rider",
    );
  });

  it("names the size of what is in the parcel", async () => {
    const shoe = {
      name_en: "Running Shoe",
      name_ne: null,
      variant_attributes: { size: "EU 41" },
      quantity: 1,
    };
    asRider({
      "GET /api/v1/rider/tasks/t1": () => json({ ...TASK, items: [shoe] }),
      "GET /api/v1/rider/tasks": () => json({ items: [TASK] }),
    });

    renderApp("/rider/tasks/t1");

    expect(await screen.findByText("Size: EU 41")).toBeVisible();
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

  it("says where the buyer finds the code when no SMS is sent", async () => {
    asRider({
      "GET /api/v1/rider/tasks/t1": () =>
        json({ ...ARRIVED, otp: { ...ARRIVED.otp, on_order_page: true } }),
    });
    renderApp("/rider/tasks/t1");
    expect(await screen.findByLabelText("Buyer's 6-digit code")).toHaveAccessibleDescription(
      /The buyer opens it on their order page\./,
    );
  });

  it("says nothing about the order page when the code went out by SMS", async () => {
    asRider({ "GET /api/v1/rider/tasks/t1": () => json(ARRIVED) });
    renderApp("/rider/tasks/t1");
    await screen.findByLabelText("Buyer's 6-digit code");
    expect(screen.queryByText(/order page/)).toBeNull();
  });

  it("says that the buyer got a new code", async () => {
    const renewed = { ...ARRIVED, otp: { ...ARRIVED.otp, reissues_left: 2 } };
    asRider({
      "GET /api/v1/rider/tasks/t1": () => json(ARRIVED),
      "POST /api/v1/rider/tasks/t1/resend-otp": () => json(renewed),
    });
    renderApp("/rider/tasks/t1");

    await userEvent.click(await screen.findByRole("button", { name: /Send the buyer a new code/ }));

    const said = await screen.findByText("The buyer has a new code. The old one no longer works.");
    expect(said).toHaveAttribute("role", "status");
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

  it("opens on orders to ship and asks the server for each queue, search and page", async () => {
    document.cookie = "tcn_csrf=csrf-token-123; path=/";
    const { requests } = mockApi({
      "GET /api/v1/auth/me": () => json(SELLER),
      "GET /api/v1/seller/orders": (request) => {
        const offset = Number(new URL(request.url).searchParams.get("offset") ?? 0);
        const order = { ...ORDER, id: `o${offset}`, number: `CM-${offset}` };
        return json({ items: [order], total: 2, next_offset: offset ? null : 1 });
      },
    });
    const user = userEvent.setup();
    const asked = () =>
      Object.fromEntries(
        new URL(requests.filter((r) => r.url.includes("/seller/orders")).at(-1)!.url).searchParams,
      );

    renderApp("/seller/orders");
    await screen.findByRole("heading", { name: "Order CM-0" });
    expect(asked()).toMatchObject({ view: "to_ship", offset: "0" });
    await user.click(screen.getByRole("button", { name: "Show more" }));
    expect(await screen.findByRole("heading", { name: "Order CM-1" })).toBeVisible();

    await user.click(screen.getByRole("button", { name: /^On the way/ }));
    await waitFor(() => expect(asked()).toMatchObject({ view: "on_the_way" }));

    await user.type(screen.getByRole("searchbox"), "CM-001{Enter}");
    await waitFor(() => expect(asked()).toEqual({ q: "CM-001", offset: "0" }));
  });

  it("words the status for the seller, not for the buyer", async () => {
    document.cookie = "tcn_csrf=csrf-token-123; path=/";
    mockApi({
      "GET /api/v1/auth/me": () => json(SELLER),
      "GET /api/v1/seller/orders": () =>
        json({
          items: [{ ...ORDER, status: "DELIVERED_AWAITING_OTP", can_ship: false }],
          total: 1,
          next_offset: null,
        }),
    });
    renderApp("/seller/orders?view=on_the_way");
    expect(await screen.findByText("Rider arrived · waiting for the code")).toBeVisible();
    expect(screen.queryByText("Rider at your door")).toBeNull();
  });

  it("names the exact item to pack, also in Nepali where many share one name", async () => {
    const [item] = ORDER.items;
    document.cookie = "tcn_csrf=csrf-token-123; path=/";
    mockApi({
      "GET /api/v1/auth/me": () => json(SELLER),
      "GET /api/v1/seller/orders": () =>
        json({
          items: [
            {
              ...ORDER,
              items: [
                { ...item, name_ne: "जुत्ता", variant_attributes: { size: "42" }, quantity: 2 },
              ],
            },
          ],
        }),
    });
    await i18n.changeLanguage("ne");
    renderApp("/seller/orders");

    const line = (await screen.findByText("जुत्ता")).closest("li")!;
    expect(line).toHaveTextContent("× २");
    expect(line).toHaveTextContent(item!.name_en);
    expect(line).toHaveTextContent("साइज: 42");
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
    const told = screen
      .getByText(/Order CM-001001-1 is handed to a rider/)
      .closest<HTMLElement>("[role=status]")!;
    expect(within(told).getByRole("link", { name: "Packing slip" })).toHaveAttribute(
      "href",
      "/seller/orders/o1/slip",
    );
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
