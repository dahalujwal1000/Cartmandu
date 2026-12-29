import { screen, waitFor, within } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { json, mockApi } from "./mockApi";
import { renderApp } from "./renderApp";

/** The last look before ordering: where it goes, what that costs, and what it can be paid with. */

afterEach(() => {
  window.localStorage.clear();
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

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
      delivery_fee_paisa: 10000,
    },
  ],
  item_count: 1,
  subtotal_paisa: 200000,
  delivery_fee_paisa: 10000,
  total_paisa: 210000,
  can_checkout: true,
};
const address = (id: string, district: string, tole: string, is_default = false) => ({
  id,
  recipient_name: "Sita Buyer",
  phone: "9800000001",
  province: "Bagmati",
  district,
  municipality: `${district} Municipality`,
  ward: 3,
  tole,
  landmark: null,
  lat: null,
  lng: null,
  is_default,
  quality_flags: [],
});
const LALITPUR = address("a1", "Lalitpur", "Pulchowk", true);
const KASKI = address("a2", "Kaski", "Lakeside");

const counter = (id: string, name: string, district: string) => ({
  id,
  name,
  district,
  address: `${name} Chowk`,
  opening_hours: "9:00-18:00",
  phone: "9800000202",
  is_active: true,
});
const PATAN = counter("p1", "Patan counter", "Lalitpur");
const POKHARA = counter("p2", "Pokhara counter", "Kaski");
const BIRATNAGAR = counter("p3", "Biratnagar counter", "Morang");

const COD = { method: "cod", available: true, reason: null };
const ESEWA = { method: "esewa", available: true, reason: null };
const LATER = { method: "esewa", available: false, reason: "coming_soon" };
const without = (reason: string, more = {}) => ({
  method: "cod",
  available: false,
  reason,
  ...more,
});

interface Shop {
  saved?: ReturnType<typeof address>[];
  /** Delivery to a district, in paisa. */
  fee?: (district: string) => number;
  counters?: ReturnType<typeof counter>[];
  options?: object[];
  chosen?: string;
}

const OFF = 5000;

/** Opens the checkout of somebody with an account. */
function open({ saved = [LALITPUR], fee = () => 15000, options = [COD], ...more }: Shop = {}) {
  document.cookie = "tcn_csrf=csrf-token-123; path=/";
  if (more.chosen) window.localStorage.setItem("cartmandu.deliveryDistrict", more.chosen);
  const counters = more.counters ?? [PATAN, POKHARA];
  const api = mockApi({
    "GET /api/v1/auth/me": () => json(BUYER),
    "GET /api/v1/cart": () => json(CART),
    "GET /api/v1/addresses": () => json(saved),
    "GET /api/v1/pickup-points": () => json({ items: counters, discount_paisa: OFF }),
    "GET /api/v1/delivery/estimate": (request) => {
      const district = new URL(request.url).searchParams.get("district")!;
      const terms = { zone: "city", days_min: 2, days_max: 3, cod_available: true };
      return json({
        district,
        estimates: [{ offer_id: "o1", ...terms, fee_paisa: fee(district) }],
      });
    },
    "POST /api/v1/checkout/quote": async (request) => {
      const body = await request.json();
      const to = saved.find((one) => one.id === body.address_id)!;
      const point = counters.find((one) => one.id === body.pickup_point_id) ?? null;
      const paid = point ? Math.max(0, fee(point.district) - OFF) : fee(to.district);
      return json({
        address: { ...to, pickup_point: point },
        shipments: [
          {
            ...CART.groups[0],
            delivery_fee_paisa: paid,
            zone: "city",
            days_min: 2,
            days_max: 3,
            earliest_date: "2026-12-30",
            latest_date: "2026-12-31",
            cod_available: !options.some((o) => "reason" in o && o.reason === "cod_not_offered"),
          },
        ],
        subtotal_paisa: 200000,
        delivery_fee_paisa: paid,
        total_paisa: 200000 + paid,
        payment_options: options,
      });
    },
  });
  renderApp("/checkout");
  return { ...api, u: userEvent.setup() };
}

const onward = async (u: UserEvent) => {
  const button = await screen.findByRole("button", { name: "Continue" });
  await waitFor(() => expect(button).toBeEnabled());
  await u.click(button);
  return screen.findByRole("region", { name: "2. Review your order" });
};
const collect = (u: UserEvent) =>
  u.click(screen.getByRole("radio", { name: /Collect from a pickup point/ }));
const placeOrder = () => screen.getByRole("button", { name: "Place order" });

describe("a saved address in another district than the chosen one", () => {
  it("waits for the buyer to say which place is meant", async () => {
    const { u } = open({ chosen: "Kaski", fee: (d) => (d === "Kaski" ? 12000 : 15000) });
    const saved = await screen.findByRole("radio", { name: /Pulchowk/ });
    expect(saved).not.toBeChecked();
    expect(screen.getByText(/You chose delivery to Kaski, but your saved/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();

    await u.click(saved);
    const review = await onward(u);
    expect(review).toHaveTextContent(
      "This goes to Lalitpur. You had chosen Kaski. Delivery costs Rs. 150 instead of Rs. 120.",
    );
  });

  it("takes the one in the chosen district before the default one", async () => {
    const { u } = open({ chosen: "Kaski", saved: [LALITPUR, KASKI] });
    await waitFor(() => expect(screen.getByRole("radio", { name: /Lakeside/ })).toBeChecked());
    expect(await onward(u)).not.toHaveTextContent("You had chosen");
  });
});

describe("an order that nothing can be paid with", () => {
  it("offers a counter where nobody takes cash", async () => {
    const { u } = open({ options: [without("cod_not_in_area"), LATER] });
    await onward(u);
    expect(placeOrder()).toBeDisabled();
    expect(placeOrder()).toHaveAccessibleDescription(/There is no cash on delivery in Lalitpur/);
    await u.click(screen.getByRole("button", { name: "Collect from a pickup point" }));
    expect(screen.getByRole("radio", { name: /Collect from a pickup point/ })).toBeChecked();
    expect(placeOrder()).toHaveAccessibleDescription("Choose a pickup point");
  });

  it("names the seller who takes no cash, and leads to the cart", async () => {
    const { u } = open({ options: [without("cod_not_offered"), LATER] });
    const review = await onward(u);
    expect(placeOrder()).toHaveAccessibleDescription(/Patan Mart doesn't take cash on delivery/);
    const back = within(review).getByRole("link", { name: "Back to cart" });
    expect(back).toHaveAttribute("href", "/cart");
  });

  it("says what a deposit is for", async () => {
    const deposit = { deposit_paisa: 50000, deposit_reasons: ["high_order_value"] };
    const { u } = open({ options: [without("deposit_unavailable", deposit), LATER] });
    const review = await onward(u);
    expect(placeOrder()).toHaveAccessibleDescription(/needs a deposit paid online/);
    expect(within(review).getByText("High order value")).toBeVisible();
    expect(within(review).getByRole("link", { name: "Back to cart" })).toBeVisible();
  });
});

describe("the counters", () => {
  it("stand by district, each with its fee and the difference to the door", async () => {
    const fees: Record<string, number> = { Kaski: 20000, Morang: 30000 };
    const { u, requests } = open({
      counters: [PATAN, POKHARA, BIRATNAGAR],
      fee: (district) => fees[district] ?? 15000,
    });
    await onward(u);
    await collect(u);
    const near = await screen.findByRole("radio", { name: /Patan counter/ });
    await waitFor(() =>
      expect(near).toHaveAccessibleName(/Delivery Rs\. 100, Rs\. 50 less than to the door/),
    );
    expect(screen.getByText("In Lalitpur")).toBeVisible();
    expect(screen.queryByRole("radio", { name: /Pokhara/ })).not.toBeInTheDocument();
    expect(requests.some((r) => r.url.includes("district=Kaski&offer"))).toBe(false);

    await u.click(screen.getByRole("button", { name: "Show 2 in other districts" }));
    const far = screen.getByRole("radio", { name: /Pokhara counter/ });
    await waitFor(() => expect(far).toHaveAccessibleName(/Rs\. 150, the same as to the door/));
    expect(far).toHaveAccessibleName(/Rs\. 200 to Kaski, minus Rs\. 50 for collecting/);
    expect(screen.getByRole("radio", { name: /Biratnagar counter/ })).toHaveAccessibleName(
      /Rs\. 250, Rs\. 100 more than to the door/,
    );
  });

  it("promise no saving where delivery is free anyway", async () => {
    const { u } = open({ fee: () => 0 });
    const review = await onward(u);
    await collect(u);
    expect(await screen.findByText("Free delivery, the same as to the door")).toBeVisible();
    expect(review).not.toHaveTextContent(/less/);
  });

  it("say that there is none nearby, and can be searched when there are many", async () => {
    const many = ["Banke", "Chitwan", "Jhapa", "Kaski", "Morang", "Parsa"];
    const { u } = open({ counters: many.map((d) => counter(d, `${d} counter`, d)) });
    await onward(u);
    await collect(u);
    expect(await screen.findByText("There is no pickup point in Lalitpur.")).toBeVisible();
    const search = screen.getByRole("searchbox", { name: "Find a pickup point" });
    await u.type(search, "jhapa");
    expect(screen.getAllByRole("radio", { name: /counter,? / })).toHaveLength(1);
    await u.clear(search);
    await u.type(search, "Atlantis");
    expect(screen.getByText("No pickup point matches this.")).toBeVisible();
  });

  it("lead the review once one is chosen, with the recipient apart from it", async () => {
    const { u } = open({ counters: [POKHARA] });
    await onward(u);
    await collect(u);
    await u.click(await screen.findByRole("radio", { name: /Pokhara counter/ }));
    const place = await screen.findByRole("region", { name: "Collect from" });
    expect(place).toHaveTextContent("Pokhara counter");
    const review = screen.getByRole("region", { name: "2. Review your order" });
    expect(review).not.toHaveTextContent("Delivering to");
    expect(review).toHaveTextContent("Nothing is brought to this address.");
    expect(within(review).getByText("Collect from: Pokhara counter, Kaski")).toBeVisible();
  });
});

describe("what happens next", () => {
  const atCounter = async (u: UserEvent) => {
    await onward(u);
    await collect(u);
    await u.click(await screen.findByRole("radio", { name: /Patan counter/ }));
    await screen.findByText("Collect from: Patan counter, Lalitpur");
    return screen.getByRole("region", { name: "2. Review your order" });
  };
  const asGift = (u: UserEvent) => u.click(screen.getByRole("checkbox", { name: /is a gift/ }));

  it("speaks of the counter for what is collected there", async () => {
    const { u } = open();
    const review = await atCounter(u);
    expect(review).toHaveTextContent("The parcel reaches the counter");
    expect(placeOrder()).toHaveAccessibleDescription("You pay in cash when you collect the order.");
    expect(review).not.toHaveTextContent(/rider|order arrives/i);
    await asGift(u);
    expect(review).toHaveTextContent("the recipient pays Rs. 2,100 at the counter");
    expect(review).not.toHaveTextContent(/rider|at the door\.|You pay|You give/);
  });

  it("speaks of the recipient for a gift", async () => {
    const { u } = open();
    const review = await onward(u);
    expect(within(review).getByText("Delivering to: Sita Buyer, Lalitpur")).toBeVisible();
    await asGift(u);
    expect(review).toHaveTextContent("They pay Rs. 2,150 in cash, then give the code.");
    expect(placeOrder()).toHaveAccessibleDescription("The recipient pays in cash.");
    expect(review).not.toHaveTextContent(/You pay|You give|You get/);
  });

  it("keeps the gift and its message when the place changes", async () => {
    const { u } = open();
    await onward(u);
    await asGift(u);
    await u.type(screen.getByRole("textbox", { name: "Gift message" }), "Happy Dashain!");
    await collect(u);
    await u.click(await screen.findByRole("radio", { name: /Patan counter/ }));
    await screen.findByText("Collect from: Patan counter, Lalitpur");
    expect(screen.getByRole("textbox", { name: "Gift message" })).toHaveValue("Happy Dashain!");
  });

  it("promises no cash where none is taken", async () => {
    const { u } = open({ options: [without("cod_not_in_area"), LATER] });
    const review = await onward(u);
    await asGift(u);
    expect(review).toHaveTextContent("Prices stay off the parcel");
    expect(review).not.toHaveTextContent(/pays|pay .* in cash/i);
  });

  it("has a prepaid parcel opened at the counter, not with a rider", async () => {
    const { u } = open({ options: [ESEWA] });
    const review = await atCounter(u);
    expect(review).toHaveTextContent("Open the parcel at the counter first.");
    expect(review).not.toHaveTextContent(/rider/i);
    await asGift(u);
    expect(review).toHaveTextContent("They open the parcel first");
    expect(review).not.toHaveTextContent(/in cash/);
  });
});
