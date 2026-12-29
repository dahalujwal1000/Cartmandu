import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { json, mockApi } from "./mockApi";
import { renderApp } from "./renderApp";

/** Pickup points (Nepal roadmap N13): collect a parcel from a counter for a lower fee. */

afterEach(() => {
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

const user = (role: string) => ({
  id: `${role}1`,
  email: `${role}@example.com`,
  full_name: `Demo ${role}`,
  role,
  is_guest: false,
  seller_profile: null,
});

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

const PULCHOWK = {
  id: "p1",
  name: "Pulchowk Pickup Counter",
  district: "Lalitpur",
  address: "Pulchowk, opposite the engineering campus",
  opening_hours: "Sun-Fri 9:00-18:00",
  phone: "9800000202",
  is_active: true,
};
const LAKESIDE = {
  ...PULCHOWK,
  id: "p2",
  name: "Lakeside Pickup Counter",
  district: "Kaski",
  address: "Lakeside Road 6",
};

function quote(fee: number, point: typeof PULCHOWK | null) {
  const { id, name, district, address, opening_hours, phone } = point ?? PULCHOWK;
  return {
    address: {
      ...SAVED,
      pickup_point: point ? { id, name, district, address, opening_hours, phone } : null,
    },
    shipments: [
      {
        seller_id: "s1",
        seller_name: "Patan Mart",
        seller_verified: true,
        ships_from_district: "Kathmandu",
        items: [ITEM],
        subtotal_paisa: 200000,
        delivery_fee_paisa: fee,
        zone: "city",
        days_min: 2,
        days_max: 3,
        earliest_date: "2026-12-09",
        latest_date: "2026-12-10",
        cod_available: true,
      },
    ],
    subtotal_paisa: 200000,
    delivery_fee_paisa: fee,
    total_paisa: 200000 + fee,
    payment_options: [{ method: "cod", available: true, reason: null }],
  };
}

describe("checkout with a pickup point", () => {
  it("lists points in the buyer's district first, re-prices and sends the point", async () => {
    document.cookie = "tcn_csrf=csrf-token-123; path=/";
    const { requests } = mockApi({
      "GET /api/v1/auth/me": () => json(user("buyer")),
      "GET /api/v1/cart": () => json(CART),
      "GET /api/v1/addresses": () => json([SAVED]),
      "GET /api/v1/pickup-points": () =>
        json({ items: [PULCHOWK, LAKESIDE], discount_paisa: 5000 }),
      "POST /api/v1/checkout/quote": async (request) => {
        const body = await request.json();
        return json(body.pickup_point_id ? quote(10000, PULCHOWK) : quote(15000, null));
      },
      "POST /api/v1/checkout": () =>
        json(
          {
            checkout_id: "c1",
            number: "CM-001001",
            payment_method: "cod",
            total_paisa: 210000,
            deposit_paisa: 0,
            orders: [],
            payment: null,
          },
          201,
        ),
      "GET /api/v1/orders": () => json({ items: [], next_offset: null }),
    });
    const u = userEvent.setup();
    renderApp("/checkout");

    const radio = await screen.findByRole("radio", { name: /Pulchowk, Lalitpur Metropolitan/ });
    await waitFor(() => expect(radio).toBeChecked());
    await u.click(screen.getByRole("button", { name: "Continue" }));

    const how = await screen.findByRole("group", { name: "How you get it" });
    expect(within(how).getByRole("radio", { name: /Deliver to the address/ })).toBeChecked();
    await u.click(within(how).getByRole("radio", { name: /Collect from a pickup point/ }));
    expect(within(how).getByText("Up to Rs. 50 less delivery per parcel")).toBeVisible();
    // Until a point is chosen, the order would go to the door.
    const placeOrder = screen.getByRole("button", { name: "Place order" });
    expect(placeOrder).toBeDisabled();
    expect(placeOrder).toHaveAccessibleDescription(/Choose a pickup point/);
    await u.click(within(how).getByRole("radio", { name: /Deliver to the address/ }));
    expect(placeOrder).toBeEnabled();
    await u.click(within(how).getByRole("radio", { name: /Collect from a pickup point/ }));
    const select = within(how).getByRole("combobox", { name: "Pickup point" });
    const options = within(select).getAllByRole("option");
    expect(options.map((o) => o.textContent)).toEqual([
      "Choose a pickup point",
      "Pulchowk Pickup Counter, Lalitpur",
      "Lakeside Pickup Counter, Kaski",
    ]);
    const list = requests.find((r) => r.url.includes("/pickup-points"))!;
    expect(new URL(list.url).searchParams.get("district")).toBe("Lalitpur");

    await u.selectOptions(select, "p1");
    const collect = await screen.findByRole("region", { name: "Collect from" });
    expect(collect).toHaveTextContent("Pulchowk Pickup Counter");
    expect(collect).toHaveTextContent("Sun-Fri 9:00-18:00");
    const quotes = requests.filter((r) => r.url.endsWith("/checkout/quote"));
    expect(await quotes.at(-1)!.json()).toEqual({ address_id: "a1", pickup_point_id: "p1" });

    await u.click(screen.getByRole("button", { name: "Place order" }));
    await waitFor(() =>
      expect(requests.some((r) => r.url.endsWith("/api/v1/checkout"))).toBe(true),
    );
    const placed = requests.find((r) => r.url.endsWith("/api/v1/checkout"))!;
    expect(await placed.json()).toMatchObject({ address_id: "a1", pickup_point_id: "p1" });
  });
});

describe("a change of place that could not be priced", () => {
  const COUPON = { code: "DASHAIN", applied: true, reason: null, discount_paisa: 1000 };

  /** The review with a counter that is priced, and a server that then stops answering prices. */
  async function atTheCounter({ coupon = false } = {}) {
    document.cookie = "tcn_csrf=csrf-token-123; path=/";
    const server = { broken: false };
    const { requests } = mockApi({
      "GET /api/v1/auth/me": () => json(user("buyer")),
      "GET /api/v1/cart": () => json(CART),
      "GET /api/v1/addresses": () => json([SAVED]),
      "GET /api/v1/pickup-points": () =>
        json({ items: [PULCHOWK, LAKESIDE], discount_paisa: 5000 }),
      "POST /api/v1/checkout/quote": async (request) => {
        const body = await request.json();
        if (server.broken) return json({ status: 500, code: "internal_error" }, 500);
        // The same total everywhere: the server could not notice a mix-up by the price.
        const point = [PULCHOWK, LAKESIDE].find((p) => p.id === body.pickup_point_id) ?? null;
        return json({ ...quote(10000, point), coupon: body.coupon_code ? COUPON : null });
      },
      "POST /api/v1/checkout": () =>
        json(
          {
            checkout_id: "c1",
            number: "CM-001001",
            payment_method: "cod",
            total_paisa: 210000,
            deposit_paisa: 0,
            orders: [],
            payment: null,
          },
          201,
        ),
      "GET /api/v1/orders": () => json({ items: [], next_offset: null }),
    });
    const u = userEvent.setup();
    renderApp("/checkout");
    const radio = await screen.findByRole("radio", { name: /Pulchowk, Lalitpur Metropolitan/ });
    await waitFor(() => expect(radio).toBeChecked());
    await u.click(screen.getByRole("button", { name: "Continue" }));
    await u.click(await screen.findByRole("radio", { name: /Collect from a pickup point/ }));
    await u.selectOptions(await screen.findByRole("combobox", { name: "Pickup point" }), "p1");
    await screen.findByRole("region", { name: "Collect from" });
    if (coupon) {
      await u.type(screen.getByLabelText("Coupon code"), "DASHAIN");
      await u.click(screen.getByRole("button", { name: "Apply" }));
      await screen.findByText(/DASHAIN applied/);
    }
    expect(screen.getByRole("button", { name: "Place order" })).toBeEnabled();
    server.broken = true;
    const placed = async () => {
      await u.click(await screen.findByRole("button", { name: "Place order" }));
      const sent = () => requests.find((r) => r.url.endsWith("/api/v1/checkout"));
      await waitFor(() => expect(sent()).toBeDefined());
      return sent()!.json();
    };
    return { u, server, placed };
  }

  it.each([false, true])(
    "from the counter to the door: no order until the door is priced (coupon: %s)",
    async (coupon) => {
      const { u, server, placed } = await atTheCounter({ coupon });

      await u.click(screen.getByRole("radio", { name: /Deliver to the address/ }));

      expect(await screen.findByText(/Something went wrong/)).toBeVisible();
      expect(screen.queryByRole("button", { name: "Place order" })).not.toBeInTheDocument();
      server.broken = false;
      await u.click(screen.getByRole("button", { name: "Continue" }));
      expect(await screen.findByRole("radio", { name: /Deliver to the address/ })).toBeChecked();
      const body = await placed();
      expect(body).toMatchObject({ address_id: "a1" });
      expect(body.pickup_point_id).toBeUndefined();
    },
  );

  it("from one counter to another: no order until the new one is priced", async () => {
    const { u, server, placed } = await atTheCounter();

    await u.selectOptions(screen.getByRole("combobox", { name: "Pickup point" }), "p2");

    expect(await screen.findByText(/Something went wrong/)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Place order" })).not.toBeInTheDocument();
    server.broken = false;
    // The buyer starts over from the address, and the page says the same as what is ordered.
    await u.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByRole("radio", { name: /Deliver to the address/ })).toBeChecked();
    expect((await placed()).pickup_point_id).toBeUndefined();
  });
});

describe("rider and pickup points", () => {
  it("sends the rider to the point, not the buyer's door", async () => {
    document.cookie = "tcn_csrf=csrf-token-123; path=/";
    const { id, name, district, address, opening_hours, phone } = PULCHOWK;
    mockApi({
      "GET /api/v1/auth/me": () => json(user("rider")),
      "GET /api/v1/rider/tasks/t1": () =>
        json({
          id: "t1",
          order_id: "o1",
          order_number: "CM-001001-1",
          attempt_no: 1,
          status: "assigned",
          payment_method: "cod",
          cod_to_collect_paisa: 210000,
          address: {
            ...SAVED,
            quality_flags: [],
            pickup_point: { id, name, district, address, opening_hours, phone },
          },
          items: [
            { name_en: "Electric Kettle", name_ne: null, variant_attributes: {}, quantity: 1 },
          ],
          ships_from_district: "Kathmandu",
          otp: null,
        }),
    });
    renderApp("/rider/tasks/t1");

    const point = await screen.findByRole("region", { name: "Take it to the pickup point" });
    expect(point).toHaveTextContent("Pulchowk Pickup Counter");
    expect(point).toHaveTextContent("Pulchowk, opposite the engineering campus");
  });
});

describe("admin pickup points", () => {
  it("adds a point and hides another", async () => {
    document.cookie = "tcn_csrf=csrf-token-123; path=/";
    let points = [PULCHOWK];
    const { requests } = mockApi({
      "GET /api/v1/auth/me": () => json(user("admin")),
      "GET /api/v1/admin/overview": () => json({}),
      "GET /api/v1/admin/pickup-points": () => json(points),
      "POST /api/v1/admin/pickup-points": async (request) => {
        const body = await request.json();
        points = [...points, { ...body, id: "p9", is_active: true }];
        return json(points.at(-1), 201);
      },
      "PATCH /api/v1/admin/pickup-points/p1": async (request) => {
        const body = await request.json();
        points = points.map((p) => (p.id === "p1" ? { ...p, ...body } : p));
        return json(points[0]);
      },
    });
    const u = userEvent.setup();
    renderApp("/admin/pickup-points");

    expect(await screen.findByRole("heading", { level: 1, name: "Pickup points" })).toBeVisible();
    await u.type(screen.getByLabelText("Name"), "Hatiya Pickup Counter");
    await u.selectOptions(screen.getByLabelText("District"), "Kaski");
    await u.type(screen.getByLabelText("Address"), "Hatiya Chowk, near the school");
    await u.type(screen.getByLabelText("Opening hours"), "Daily 8:00-19:00");
    await u.type(screen.getByLabelText("Phone"), "9800000299");
    await u.click(screen.getByRole("button", { name: "Add pickup point" }));

    expect(await screen.findByRole("cell", { name: "Hatiya Pickup Counter" })).toBeVisible();
    const added = requests.find((r) => r.method === "POST" && r.url.endsWith("/pickup-points"))!;
    expect(await added.json()).toEqual({
      name: "Hatiya Pickup Counter",
      district: "Kaski",
      address: "Hatiya Chowk, near the school",
      opening_hours: "Daily 8:00-19:00",
      phone: "9800000299",
    });

    const row = screen.getByRole("row", { name: /Pulchowk Pickup Counter/ });
    await u.click(within(row).getByRole("button", { name: "Hide" }));
    expect(await within(row).findByRole("button", { name: "Show" })).toBeVisible();
    const hide = requests.find((r) => r.method === "PATCH")!;
    expect(await hide.json()).toEqual({ is_active: false });
  });
});
