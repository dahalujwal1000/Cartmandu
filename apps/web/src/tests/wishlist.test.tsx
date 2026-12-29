import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { EMPTY_CART, json, mockApi, problem } from "./mockApi";
import { renderApp } from "./renderApp";

const BUYER = {
  id: "00000000-0000-4000-8000-000000000001",
  email: "sita@example.com",
  full_name: "Sita Buyer",
  phone: null,
  role: "buyer",
  is_guest: false,
  seller_profile: null,
};

const KETTLE = {
  id: "p1",
  slug: "kettle",
  name_en: "Electric Kettle",
  name_ne: null,
  brand: "Himali",
  category: { slug: "kitchen", name_en: "Kitchen", name_ne: null },
  best_price_paisa: 180000,
  mrp_paisa: null,
  offer_count: 1,
  in_stock: true,
  cod_available: true,
  image: null,
};

const offer = (id: string, price: number, stock: number) => ({
  id,
  seller_id: `s-${id}`,
  seller_name: `Shop ${id}`,
  seller_verified: true,
  price_paisa: price,
  delivery_fee_paisa: 10000,
  landed_price_paisa: price + 10000,
  stock,
  cod_available: true,
  delivery_days_min: 2,
  delivery_days_max: 3,
});
const variant = (id: string, offers: unknown[]) => ({ id, sku: id, attributes: {}, offers });
const DETAIL = {
  ...KETTLE,
  description: null,
  parent_category: null,
  is_local_product: false,
  images: [],
  variants: [
    variant("v1", [offer("gone", 150000, 0), offer("dear", 190000, 4), offer("best", 170000, 4)]),
  ],
  price_history: [],
  lowest_in_30_days: false,
};

const saved = (items: unknown[]) => json({ items, limit: 200 });
const ITEM = {
  product: KETTLE,
  saved_at: "2026-12-01T00:00:00Z",
  price_at_add_paisa: 200000,
  wants_stock_alert: true,
};

function signedIn(extra: Parameters<typeof mockApi>[0] = {}) {
  document.cookie = "tcn_csrf=csrf-token-123; path=/";
  return mockApi({ "GET /api/v1/auth/me": () => json(BUYER), ...extra });
}

afterEach(() => {
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

describe("wishlist", () => {
  it("saves a product from its card", async () => {
    const { requests } = signedIn({
      "GET /api/v1/products": () => json({ items: [KETTLE], next_cursor: null }),
      "GET /api/v1/wishlist": () => saved([]),
      "PUT /api/v1/wishlist/kettle": () => saved([ITEM]),
    });
    const user = userEvent.setup();
    renderApp("/products");

    const heart = await screen.findByRole("button", {
      name: "Save Electric Kettle to your wishlist",
    });
    expect(heart).toHaveAttribute("aria-pressed", "false");
    await user.click(heart);
    expect(await screen.findByRole("button", { name: /Save Electric Kettle/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(requests.some((r) => r.method === "PUT")).toBe(true);
  });

  it("asks guests to sign in instead", async () => {
    mockApi({ "GET /api/v1/products": () => json({ items: [KETTLE], next_cursor: null }) });
    renderApp("/products");
    expect(
      await screen.findByRole("link", { name: "Sign in to save Electric Kettle" }),
    ).toHaveAttribute("href", "/login");
  });

  it("tells a guest why to sign in, and saves the item once they have", async () => {
    let user: object | null = null;
    const { requests } = mockApi({
      "GET /api/v1/auth/me": () => (user ? json(user) : problem(401, "not_authenticated")),
      "GET /api/v1/products": () => json({ items: [KETTLE], next_cursor: null }),
      "GET /api/v1/wishlist": () => saved([]),
      "PUT /api/v1/wishlist/kettle": () => saved([ITEM]),
      "POST /api/v1/auth/login": () => {
        user = BUYER;
        document.cookie = "tcn_csrf=csrf-token-123; path=/";
        return json(BUYER);
      },
    });
    const pointer = userEvent.setup();
    renderApp("/products");

    await pointer.click(
      await screen.findByRole("link", { name: "Sign in to save Electric Kettle" }),
    );
    const sheet = within(await screen.findByRole("dialog", { name: "Sign in to save this item" }));
    await pointer.click(await sheet.findByRole("radio", { name: "Email" }));
    await pointer.type(sheet.getByLabelText("Email address"), "sita@example.com");
    await pointer.type(sheet.getByLabelText("Password"), "cartmandu-demo");
    await pointer.click(sheet.getByRole("button", { name: "Sign in" }));

    await waitFor(() =>
      expect(screen.getByRole("button", { name: /Save Electric Kettle/ })).toHaveAttribute(
        "aria-pressed",
        "true",
      ),
    );
    expect(requests.filter((r) => r.method === "PUT")).toHaveLength(1);
  });

  it("shows the heart of a saved product in red", async () => {
    signedIn({
      "GET /api/v1/products": () => json({ items: [KETTLE], next_cursor: null }),
      "GET /api/v1/wishlist": () => saved([ITEM]),
    });
    renderApp("/products");

    const heart = await screen.findByRole("button", { name: /Save Electric Kettle/ });
    await waitFor(() => expect(heart).toHaveAttribute("aria-pressed", "true"));
    expect(heart).toHaveClass("text-madder-700");
    expect(heart).not.toHaveClass("text-stone-700");
  });

  it("lists saved products with the price when saved", async () => {
    signedIn({ "GET /api/v1/wishlist": () => saved([ITEM]) });
    renderApp("/wishlist");

    expect(await screen.findByText("Was Rs. 2,000 when you saved it")).toBeVisible();
    expect(screen.queryByRole("button", { name: /^Remove/ })).not.toBeInTheDocument();
  });

  it("offers the stock alert only for an item that is out of stock", async () => {
    const gone = { ...ITEM, product: { ...KETTLE, slug: "pot", name_en: "Pot", in_stock: false } };
    const { requests } = signedIn({
      "GET /api/v1/wishlist": () => saved([ITEM, gone]),
      "PATCH /api/v1/wishlist/pot": () => saved([ITEM, { ...gone, wants_stock_alert: false }]),
    });
    const user = userEvent.setup();
    renderApp("/wishlist");

    await screen.findByRole("button", { name: "Add to cart: Electric Kettle" });
    expect(screen.queryByRole("button", { name: "Add to cart: Pot" })).not.toBeInTheDocument();
    await user.click(screen.getByLabelText("Tell me when it is back in stock"));
    const patch = requests.find((r) => r.method === "PATCH");
    expect(await patch!.json()).toEqual({ wants_stock_alert: false });
  });

  it("puts a saved item in the cart, from the cheapest seller with stock", async () => {
    const { requests } = signedIn({
      "GET /api/v1/wishlist": () => saved([ITEM]),
      "GET /api/v1/products/kettle": () => json(DETAIL),
      "POST /api/v1/cart/items": () => json({ ...EMPTY_CART, item_count: 1 }),
    });
    const user = userEvent.setup();
    renderApp("/wishlist");

    await user.click(await screen.findByRole("button", { name: "Add to cart: Electric Kettle" }));

    expect(await screen.findByText("Added to your cart.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View cart" })).toHaveAttribute("href", "/cart");
    const post = requests.find((r) => r.url.endsWith("/api/v1/cart/items"));
    expect(await post!.json()).toEqual({ offer_id: "best", quantity: 1, buy_now: false });
  });

  it("opens the product when there is something to choose first", async () => {
    const { requests } = signedIn({
      "GET /api/v1/wishlist": () => saved([ITEM]),
      "GET /api/v1/products/kettle": () =>
        json({
          ...DETAIL,
          variants: [
            variant("v1", [offer("red", 1, 4)]),
            { ...variant("v2", [offer("blue", 2, 4)]), attributes: { colour: "blue" } },
          ],
        }),
    });
    const user = userEvent.setup();
    renderApp("/wishlist");

    await user.click(await screen.findByRole("button", { name: "Add to cart: Electric Kettle" }));

    expect(await screen.findByRole("heading", { name: "Electric Kettle", level: 1 })).toBeVisible();
    expect(requests.some((r) => r.url.endsWith("/api/v1/cart/items"))).toBe(false);
  });

  it("says why a saved item could not be added", async () => {
    signedIn({
      "GET /api/v1/wishlist": () => saved([ITEM]),
      "GET /api/v1/products/kettle": () => json(DETAIL),
      "POST /api/v1/cart/items": () => problem(409, "insufficient_stock"),
    });
    const user = userEvent.setup();
    renderApp("/wishlist");

    await user.click(await screen.findByRole("button", { name: "Add to cart: Electric Kettle" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/stock/i);
    expect(screen.getByRole("button", { name: "Add to cart: Electric Kettle" })).toBeEnabled();
  });

  it("words price alerts and links them to the product", async () => {
    const { requests } = signedIn({
      "POST /api/v1/notifications/n1/read": () => new Response(null, { status: 204 }),
      "GET /api/v1/products/kettle": () => json({}),
      "GET /api/v1/notifications": () =>
        json({
          items: [
            {
              id: "n1",
              kind: "buyer.price_drop",
              audience: "buyer",
              order_id: null,
              order_number: null,
              product_slug: "kettle",
              product_name: "Electric Kettle",
              price_paisa: 180000,
              created_at: "2026-12-10T05:00:00Z",
              read: false,
            },
          ],
          total: 1,
          unread: 1,
          next_offset: null,
        }),
    });
    renderApp("/notifications");
    const text = await screen.findByText("Electric Kettle is now Rs. 1,800, cheaper than before.");
    expect(text).toBeVisible();
    await userEvent.setup().click(text);
    await waitFor(() =>
      expect(requests.some((r) => new URL(r.url).pathname === "/api/v1/products/kettle")).toBe(
        true,
      ),
    );
  });
});

/** An answer that comes when the test says so. */
function later() {
  let answer: (response: Response) => void = () => undefined;
  const response = new Promise<Response>((resolve) => (answer = resolve));
  return { handler: () => response, answer: (r: Response) => answer(r) };
}

const heart = () => screen.findByRole("button", { name: /Save Electric Kettle/ });

describe("the heart", () => {
  const LIST = { "GET /api/v1/products": () => json({ items: [KETTLE], next_cursor: null }) };

  it("answers at once, before the server does", async () => {
    const put = later();
    signedIn({
      ...LIST,
      "GET /api/v1/wishlist": () => saved([]),
      "PUT /api/v1/wishlist/kettle": put.handler,
    });
    const user = userEvent.setup();
    renderApp("/products");

    await user.click(await heart());

    expect(await heart()).toHaveAttribute("aria-pressed", "true");
    put.answer(saved([ITEM]));
    await waitFor(async () => expect(await heart()).toHaveAttribute("aria-pressed", "true"));
  });

  it("takes a tap while the list is still on its way", async () => {
    const list = later();
    const { requests } = signedIn({
      ...LIST,
      "GET /api/v1/wishlist": list.handler,
      "PUT /api/v1/wishlist/kettle": () => saved([ITEM]),
    });
    const user = userEvent.setup();
    renderApp("/products");

    await user.click(await heart());

    expect(await heart()).toHaveAttribute("aria-pressed", "true");
    await waitFor(() => expect(requests.some((r) => r.method === "PUT")).toBe(true));
    list.answer(saved([]));
    await waitFor(async () => expect(await heart()).toHaveAttribute("aria-pressed", "true"));
  });

  it("goes back and says why when the product could not be saved", async () => {
    signedIn({
      ...LIST,
      "GET /api/v1/wishlist": () => saved([]),
      "PUT /api/v1/wishlist/kettle": () => problem(409, "wishlist_full"),
    });
    const user = userEvent.setup();
    renderApp("/products");

    await user.click(await heart());

    const notice = await screen.findByRole("alert");
    expect(notice).toHaveTextContent("Electric Kettle was not saved");
    expect(notice).toHaveTextContent("Your wishlist is full. Remove something from it first.");
    expect(await heart()).toHaveAttribute("aria-pressed", "false");
    await user.click(within(notice).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("follows two quick taps in their order", async () => {
    const put = later();
    const { requests } = signedIn({
      ...LIST,
      "GET /api/v1/wishlist": () => saved([]),
      "PUT /api/v1/wishlist/kettle": put.handler,
      "DELETE /api/v1/wishlist/kettle": () => saved([]),
    });
    const user = userEvent.setup();
    renderApp("/products");

    await user.click(await heart());
    await user.click(await heart());

    expect(await heart()).toHaveAttribute("aria-pressed", "false");
    const sent = () => requests.map((r) => r.method).filter((m) => m !== "GET");
    expect(sent()).toEqual(["PUT"]);
    put.answer(saved([ITEM]));
    await waitFor(() => expect(sent()).toEqual(["PUT", "DELETE"]));
    await waitFor(async () => expect(await heart()).toHaveAttribute("aria-pressed", "false"));
  });
});

describe("the stock alert", () => {
  const GONE = { ...ITEM, product: { ...KETTLE, in_stock: false } };
  const box = () => screen.findByRole("checkbox", { name: "Tell me when it is back in stock" });

  it("answers at once", async () => {
    const patch = later();
    signedIn({
      "GET /api/v1/wishlist": () => saved([GONE]),
      "PATCH /api/v1/wishlist/kettle": patch.handler,
    });
    renderApp("/wishlist");

    await userEvent.click(await box());

    expect(await box()).not.toBeChecked();
    patch.answer(saved([{ ...GONE, wants_stock_alert: false }]));
    await waitFor(async () => expect(await box()).not.toBeChecked());
  });

  it("goes back and says so when it could not be changed", async () => {
    signedIn({
      "GET /api/v1/wishlist": () => saved([GONE]),
      "PATCH /api/v1/wishlist/kettle": () => problem(500, "internal_error"),
    });
    renderApp("/wishlist");

    await userEvent.click(await box());

    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong");
    expect(await box()).toBeChecked();
  });
});

describe("taking something off the wishlist page", () => {
  function open() {
    let items = [ITEM];
    const api = signedIn({
      "GET /api/v1/wishlist": () => saved(items),
      "DELETE /api/v1/wishlist/kettle": () => saved((items = [])),
      "PUT /api/v1/wishlist/kettle": () => saved((items = [ITEM])),
    });
    return { ...api, view: renderApp("/wishlist"), user: userEvent.setup() };
  }

  it("leaves it in its place with a way back", async () => {
    const { user, requests } = open();
    await screen.findByRole("button", { name: "Add to cart: Electric Kettle" });

    await user.click(await heart());

    const undo = await screen.findByRole("button", { name: "Undo: Electric Kettle" });
    expect(screen.getByRole("link", { name: "Electric Kettle" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Add to cart/ })).not.toBeInTheDocument();
    await user.click(undo);

    expect(
      await screen.findByRole("button", { name: "Add to cart: Electric Kettle" }),
    ).toBeVisible();
    expect(await heart()).toHaveAttribute("aria-pressed", "true");
    await waitFor(() => expect(requests.some((r) => r.method === "PUT")).toBe(true));
  });

  it("is gone on the next visit", async () => {
    const { user, view, requests } = open();
    await user.click(await heart());
    await waitFor(() => expect(requests.some((r) => r.method === "DELETE")).toBe(true));

    await act(() => view.router.navigate("/products"));
    await act(() => view.router.navigate("/wishlist"));

    expect(await screen.findByText(/Nothing saved yet/)).toBeVisible();
  });
});
