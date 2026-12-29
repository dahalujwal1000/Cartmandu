import { screen, waitFor, within } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { json, mockApi, problem } from "./mockApi";
import { renderApp } from "./renderApp";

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

const READY_CART = {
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

function quoteFor(address: Record<string, unknown>, cod = true) {
  return {
    address: { lat: null, lng: null, quality_flags: [], ...address },
    shipments: [
      {
        seller_id: "s1",
        seller_name: "Patan Mart",
        seller_verified: true,
        ships_from_district: "Kathmandu",
        items: [ITEM],
        subtotal_paisa: 200000,
        delivery_fee_paisa: 15000,
        zone: "city",
        days_min: 2,
        days_max: 3,
        earliest_date: "2026-12-09",
        latest_date: "2026-12-10",
        cod_available: cod,
      },
    ],
    subtotal_paisa: 200000,
    delivery_fee_paisa: 15000,
    total_paisa: 215000,
    payment_options: [
      cod
        ? { method: "cod", available: true, reason: null }
        : { method: "cod", available: false, reason: "cod_not_in_area" },
      { method: "esewa", available: false, reason: "coming_soon" },
      { method: "khalti", available: false, reason: "coming_soon" },
    ],
  };
}

async function fillAddress(user: UserEvent, phone = "+977 980-000-0002") {
  await user.type(screen.getByLabelText("Recipient's name"), "Ram Guest");
  await user.type(screen.getByLabelText("Mobile number"), phone);
  const province = screen.getByLabelText("Province");
  await waitFor(() =>
    expect(within(province).getByRole("option", { name: "Gandaki" })).toBeTruthy(),
  );
  await user.selectOptions(province, "Gandaki");
  await user.selectOptions(screen.getByLabelText("District"), "Kaski");
  await user.type(screen.getByLabelText("Municipality / Rural municipality"), "Pokhara");
  await user.type(screen.getByLabelText("Ward no. (optional)"), "6");
}

describe("guest checkout", () => {
  it("prices the cart for a typed landmark address", async () => {
    const { requests } = mockApi({
      "GET /api/v1/cart": () => json(READY_CART),
      "POST /api/v1/checkout/quote": async (request) => {
        const body = (await request.json()) as { address: Record<string, unknown> };
        return json(
          quoteFor({ ...body.address, quality_flags: ["missing_tole", "missing_landmark"] }),
        );
      },
    });
    const user = userEvent.setup();

    renderApp("/checkout");
    expect(await screen.findByText("You are checking out as a guest.")).toBeInTheDocument();
    await fillAddress(user);
    await user.click(screen.getByRole("button", { name: "Continue" }));

    const review = await screen.findByRole("region", { name: "2. Review your order" });
    const sent = await requests.find((r) => r.url.endsWith("/checkout/quote"))!.json();
    expect(sent).toEqual({
      address: {
        recipient_name: "Ram Guest",
        phone: "9800000002",
        province: "Gandaki",
        district: "Kaski",
        municipality: "Pokhara",
        ward: 6,
        tole: null,
        landmark: null,
      },
    });
    expect(within(review).getByText("Shipment 1 · Patan Mart")).toBeInTheDocument();
    expect(
      within(review).getByText(
        "Arrives Wed 9 Dec (23 Mangsir 2083 BS) to Thu 10 Dec (24 Mangsir 2083 BS)",
      ),
    ).toBeInTheDocument();
    expect(within(review).getByText("Add a nearby landmark.")).toBeInTheDocument();
    expect(within(review).getByText("Rs. 2,150")).toBeInTheDocument();
    expect(within(review).getByRole("radio", { name: /Cash on delivery/ })).toBeChecked();
    expect(within(review).getByRole("radio", { name: /eSewa/ })).toBeDisabled();
    expect(within(review).getByRole("button", { name: "Buyer protection" })).toHaveAttribute(
      "type",
      "button",
    );
    expect(within(review).getByRole("button", { name: "Place order" })).toBeEnabled();
    expect(within(review).getByText("You pay in cash when the order arrives.")).toBeInTheDocument();
  });

  it("compares the fee with what the cart said for the chosen district", async () => {
    window.localStorage.setItem("cartmandu.deliveryDistrict", "Kaski");
    let known = 15000;
    mockApi({
      "GET /api/v1/cart": () => json(READY_CART),
      "GET /api/v1/delivery/estimate": () =>
        json({
          district: "Kaski",
          estimates: [
            {
              offer_id: ITEM.offer_id,
              zone: "city",
              days_min: 2,
              days_max: 3,
              fee_paisa: known,
              cod_available: true,
            },
          ],
        }),
      "POST /api/v1/checkout/quote": async (request) =>
        json(quoteFor(((await request.json()) as { address: Record<string, unknown> }).address)),
    });
    const user = userEvent.setup();
    const { unmount } = renderApp("/checkout");
    await screen.findByText("You are checking out as a guest.");
    await fillAddress(user);
    await user.click(screen.getByRole("button", { name: "Continue" }));
    // The seller's own fee is Rs. 100, but the cart said Rs. 150 for Kaski: nothing changed.
    expect(await screen.findByRole("region", { name: "2. Review your order" })).toBeVisible();
    expect(screen.queryByText(/The cart estimate was/)).not.toBeInTheDocument();
    unmount();

    known = 12000;
    renderApp("/checkout");
    await screen.findByText("You are checking out as a guest.");
    await fillAddress(user);
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(
      await screen.findByText(
        "Delivery for this address is Rs. 150. The cart estimate was Rs. 120.",
      ),
    ).toBeVisible();
  });

  it("names the size of every item, before and in the review", async () => {
    const shoe = { ...ITEM, variant_attributes: { size: "EU 41" } };
    mockApi({
      "GET /api/v1/cart": () =>
        json({ ...READY_CART, groups: [{ ...READY_CART.groups[0], items: [shoe] }] }),
      "POST /api/v1/checkout/quote": async (request) => {
        const { address } = (await request.json()) as { address: Record<string, unknown> };
        const quote = quoteFor(address);
        return json({ ...quote, shipments: [{ ...quote.shipments[0], items: [shoe] }] });
      },
    });
    const user = userEvent.setup();
    renderApp("/checkout");
    expect((await screen.findAllByText("Size: EU 41")).length).toBeGreaterThan(0);

    await fillAddress(user);
    await user.click(screen.getByRole("button", { name: "Continue" }));

    const review = await screen.findByRole("region", { name: "2. Review your order" });
    expect(within(review).getByText("Size: EU 41")).toBeVisible();
  });

  it("counts and lists only the items being ordered, and says the rest stay", async () => {
    const shawl = { ...ITEM, id: "i2", offer_id: "o2", name_en: "Shawl", selected: false };
    const [group] = READY_CART.groups;
    mockApi({
      "GET /api/v1/cart": () =>
        json({
          ...READY_CART,
          groups: [{ ...group, items: [ITEM, { ...shawl, quantity: 2 }] }],
          item_count: 3,
        }),
    });

    renderApp("/checkout");

    expect(await screen.findByText("(1 item)")).toBeInTheDocument();
    expect(screen.queryByText("Shawl")).not.toBeInTheDocument();
    expect(screen.getAllByText("Your other items stay in your cart.")[0]).toBeInTheDocument();
  });

  it('tells the phone how to fill each field in, and leaves its "next" key alone', async () => {
    // Chrome for Android goes to the next field by itself. With enterkeyhint="next" the key looks
    // the same but sends the form, and every field still to come turns red.
    mockApi({ "GET /api/v1/cart": () => json(READY_CART) });
    renderApp("/checkout");
    const keys = async (label: RegExp) => {
      const field = await screen.findByLabelText(label);
      return [field.getAttribute("autocomplete"), field.getAttribute("enterkeyhint")];
    };
    expect(await keys(/^Recipient/)).toEqual(["name", null]);
    expect(await keys(/^Mobile|^Phone/)).toEqual(["tel-national", null]);
    expect(await keys(/^Province/)).toEqual(["address-level1", null]);
    expect(await keys(/^District/)).toEqual(["address-level2", null]);
    expect(await keys(/^Municipality/)).toEqual(["address-level3", null]);
    expect(await keys(/^Ward/)).toEqual(["off", null]);
    expect(await keys(/^Tole/)).toEqual(["address-line1", null]);
    expect(await keys(/^Landmark|^Nearest/)).toEqual(["address-line2", "done"]);
  });

  it("checks the form before asking the server", async () => {
    const { requests } = mockApi({ "GET /api/v1/cart": () => json(READY_CART) });
    const user = userEvent.setup();

    renderApp("/checkout");
    await screen.findByText("You are checking out as a guest.");
    await fillAddress(user, "01-5550000");
    await user.click(screen.getByRole("button", { name: "Continue" }));

    expect(screen.getByText("Enter a 10-digit mobile number starting with 9")).toBeInTheDocument();
    expect(screen.getByLabelText("Mobile number")).toHaveAttribute("aria-invalid", "true");
    expect(requests.some((r) => r.url.endsWith("/checkout/quote"))).toBe(false);
  });

  describe("mistakes in the address", () => {
    async function openForm() {
      const api = mockApi({ "GET /api/v1/cart": () => json(READY_CART) });
      const user = userEvent.setup();
      renderApp("/checkout");
      await screen.findByText("You are checking out as a guest.");
      return { ...api, user, submit: screen.getByRole("button", { name: "Continue" }) };
    }

    it("moves to the first empty field", async () => {
      const { user, submit } = await openForm();

      await user.click(submit);

      expect(screen.getByLabelText("Recipient's name")).toHaveFocus();
    });

    it("moves to the only wrong field, wherever it is in the form", async () => {
      const { user, submit } = await openForm();
      await fillAddress(user);
      await user.clear(screen.getByLabelText("Ward no. (optional)"));
      await user.type(screen.getByLabelText("Ward no. (optional)"), "99");

      await user.click(submit);

      expect(screen.getByLabelText("Ward no. (optional)")).toHaveFocus();
    });

    it("moves to a list too, and says what is missing there", async () => {
      const { user, submit } = await openForm();
      await user.type(screen.getByLabelText("Recipient's name"), "Ram Guest");
      await user.type(screen.getByLabelText("Mobile number"), "9800000002");

      await user.click(submit);

      const province = screen.getByLabelText("Province");
      expect(province).toHaveFocus();
      expect(province).toHaveAccessibleDescription("Choose a province");
    });

    it("drops a message as soon as its field is right", async () => {
      const { user, submit } = await openForm();
      await fillAddress(user, "98000");
      await user.click(submit);
      const phone = screen.getByLabelText("Mobile number");
      expect(phone).toHaveFocus();
      expect(phone).toHaveAttribute("aria-invalid", "true");

      await user.type(phone, "00002");

      expect(phone).not.toHaveAttribute("aria-invalid");
      expect(
        screen.queryByText("Enter a 10-digit mobile number starting with 9"),
      ).not.toBeInTheDocument();
    });
  });

  it("says which address fields can be skipped", async () => {
    mockApi({ "GET /api/v1/cart": () => json(READY_CART) });

    renderApp("/checkout");
    await screen.findByText("You are checking out as a guest.");

    const optional = screen.getAllByLabelText(/\(optional\)$/);
    expect(optional).toEqual([
      screen.getByLabelText(/^Ward no\./),
      screen.getByLabelText(/^Tole/),
      screen.getByLabelText(/^Nearest landmark/),
    ]);
  });

  it("explains why cash on delivery is unavailable", async () => {
    mockApi({
      "GET /api/v1/cart": () => json(READY_CART),
      "POST /api/v1/checkout/quote": () => json(quoteFor({ ...SAVED }, false)),
    });
    const user = userEvent.setup();

    renderApp("/checkout");
    await screen.findByText("You are checking out as a guest.");
    await fillAddress(user);
    await user.click(screen.getByRole("button", { name: "Continue" }));

    expect(await screen.findByText("Not available in your district")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Cash on delivery/ })).toBeDisabled();
  });

  it("leads people with an empty cart to the products", async () => {
    mockApi();

    renderApp("/checkout");

    expect(
      await screen.findByRole("heading", { level: 1, name: "There is nothing to check out" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Browse products" })).toHaveAttribute(
      "href",
      "/products",
    );
  });

  it("sends people back to a cart with items that cannot be ordered", async () => {
    mockApi({ "GET /api/v1/cart": () => json({ ...READY_CART, can_checkout: false }) });

    renderApp("/checkout");

    expect(
      await screen.findByRole("heading", { level: 1, name: "Your cart needs a look first" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to cart" })).toHaveAttribute("href", "/cart");
  });

  it("does not call the cart empty when it could not be read", async () => {
    mockApi({ "GET /api/v1/cart": () => problem(500, "internal_error") });

    renderApp("/checkout");

    expect(await screen.findByText("Something went wrong. Please try again.")).toBeInTheDocument();
    expect(screen.queryByText("There is nothing to check out")).not.toBeInTheDocument();
  });
});

describe("buyer checkout", () => {
  function signedIn(extra: Record<string, (r: Request) => Response | Promise<Response>> = {}) {
    document.cookie = "tcn_csrf=csrf-token-123; path=/";
    return mockApi({
      "GET /api/v1/auth/me": () => json(BUYER),
      "GET /api/v1/cart": () => json(READY_CART),
      "GET /api/v1/addresses": () => json([SAVED]),
      ...extra,
    });
  }

  it("uses the default saved address", async () => {
    const { requests } = signedIn({ "POST /api/v1/checkout/quote": () => json(quoteFor(SAVED)) });
    const user = userEvent.setup();

    renderApp("/checkout");
    const radio = await screen.findByRole("radio", {
      name: /Pulchowk, Lalitpur Metropolitan City-3/,
    });
    await waitFor(() => expect(radio).toBeChecked());
    await user.click(screen.getByRole("button", { name: "Continue" }));

    expect(await screen.findByText("Shipment 1 · Patan Mart")).toBeInTheDocument();
    const quote = requests.find((r) => r.url.endsWith("/checkout/quote"))!;
    expect(await quote.json()).toEqual({ address_id: "a1" });
    expect(quote.headers.get("X-CSRF-Token")).toBe("csrf-token-123");
  });

  it("saves a new address, then prices the cart for it", async () => {
    const { requests } = signedIn({
      "POST /api/v1/addresses": () => json({ ...SAVED, id: "a2", is_default: false }, 201),
      "POST /api/v1/checkout/quote": () => json(quoteFor(SAVED)),
    });
    const user = userEvent.setup();

    renderApp("/checkout");
    await user.click(await screen.findByRole("radio", { name: "Deliver to a new address" }));
    await fillAddress(user);
    expect(screen.getByRole("checkbox", { name: "Save this address to my account" })).toBeChecked();
    await user.click(screen.getByRole("button", { name: "Continue" }));

    expect(await screen.findByText("Shipment 1 · Patan Mart")).toBeInTheDocument();
    const quote = requests.find((r) => r.url.endsWith("/checkout/quote"))!;
    expect(await quote.json()).toEqual({ address_id: "a2" });
  });

  it("tells sellers that only buyers can shop", async () => {
    document.cookie = "tcn_csrf=csrf-token-123; path=/";
    mockApi({
      "GET /api/v1/auth/me": () =>
        json({
          ...BUYER,
          role: "seller",
          seller_profile: { business_name: "Pasal", verification_status: "verified" },
        }),
      "GET /api/v1/cart": () => problem(403, "buyers_only"),
    });

    renderApp("/checkout");

    expect(
      await screen.findByText("Only buyer accounts can shop. Sign in with a buyer account."),
    ).toBeInTheDocument();
  });
});

describe("address book", () => {
  it("lists saved addresses on the account page with quality hints", async () => {
    document.cookie = "tcn_csrf=csrf-token-123; path=/";
    mockApi({
      "GET /api/v1/auth/me": () => json(BUYER),
      "GET /api/v1/addresses": () =>
        json([{ ...SAVED, landmark: null, quality_flags: ["missing_landmark"] }]),
    });

    renderApp("/account");

    const book = await screen.findByRole("region", { name: "Saved addresses" });
    expect(await within(book).findByText("Default address")).toBeInTheDocument();
    expect(within(book).getByText("Add a nearby landmark.")).toBeInTheDocument();
  });

  it("retries a failed address read instead of showing an empty book", async () => {
    document.cookie = "tcn_csrf=csrf-token-123; path=/";
    let fail = true;
    mockApi({
      "GET /api/v1/auth/me": () => json(BUYER),
      "GET /api/v1/addresses": () => (fail ? problem(503, "unavailable") : json([SAVED])),
    });
    const user = userEvent.setup();
    renderApp("/account");
    const book = await screen.findByRole("region", { name: "Saved addresses" });
    expect(await within(book).findByText("Could not load your saved addresses.")).toBeVisible();
    expect(within(book).queryByText("No saved addresses yet.")).toBeNull();
    fail = false;
    await user.click(within(book).getByRole("button", { name: "Retry" }));
    expect(await within(book).findByText("Default address")).toBeVisible();
  });

  it("only deletes a saved address after confirmation", async () => {
    document.cookie = "tcn_csrf=csrf-token-123; path=/";
    let deleted = false;
    mockApi({
      "GET /api/v1/auth/me": () => json(BUYER),
      "GET /api/v1/addresses": () => json(deleted ? [] : [SAVED]),
      "DELETE /api/v1/addresses/a1": () => {
        deleted = true;
        return json(null, 204);
      },
    });
    const user = userEvent.setup();

    renderApp("/account");
    const trigger = await screen.findByRole("button", { name: "Remove" });
    await user.click(trigger);
    expect(deleted).toBe(false);
    await user.click(
      within(screen.getByRole("region", { name: "Saved addresses" })).getByRole("button", {
        name: "Cancel",
      }),
    );
    expect(screen.queryByRole("button", { name: "Delete address" })).toBeNull();
    expect(deleted).toBe(false);
    await user.click(trigger);
    await user.click(screen.getByRole("button", { name: "Delete address" }));
    expect(await screen.findByText("No saved addresses yet.")).toBeInTheDocument();
  });
});
