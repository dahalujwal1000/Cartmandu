import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { json, mockApi, NO_ADS } from "./mockApi";
import { renderApp } from "./renderApp";

/** The rows of the home page: a mix of the shop's categories, and no product twice. */

function product(id: string) {
  return {
    id,
    slug: id,
    name_en: id,
    name_ne: null,
    brand: null,
    category: { slug: "home-lifestyle", name_en: "Home & Lifestyle", name_ne: null },
    best_price_paisa: 120_000,
    mrp_paisa: null,
    offer_count: 1,
    in_stock: true,
    cod_available: true,
    image: null,
    rating_average: null,
    rating_count: 0,
  };
}
const deal = (id: string) => ({
  product: product(id),
  offer_id: "offer-" + id,
  seller_name: "Patan Mart",
  price_paisa: 80_000,
  delivery_fee_paisa: 0,
  usual_price_paisa: 100_000,
  drop_percent: 20,
});
const page = (items: unknown[]) => json({ items, next_cursor: null });

const row = (name: string) => screen.findByRole("region", { name });
const namesIn = (region: HTMLElement) =>
  within(region)
    .queryAllByRole("heading", { level: 3 })
    .map((h) => h.textContent);

/** How the whole shop's products were asked for; the hero's collections name a category. */
const sortsAsked = (requests: Request[]) =>
  requests
    .map((r) => new URL(r.url))
    .filter((url) => url.pathname === "/api/v1/products" && !url.searchParams.has("category"))
    .map((url) => url.searchParams.get("sort"));

/** The popular row has the lamp and the kettle; they are also a deal and new. */
const rows = {
  "GET /api/v1/recommendations": () =>
    json({
      items: ["lamp", "kettle"].map((id) => ({ product: product(id), reason: "popular" })),
      fallback: false,
      model_version: null,
    }),
  "GET /api/v1/deals": () => page([deal("lamp"), deal("boots")]),
  "GET /api/v1/products": () => page(["kettle", "boots", "tent", "shawl"].map(product)),
};

describe("the rows of the home page", () => {
  it("show every product once: the first row that has it keeps it", async () => {
    mockApi(rows);
    renderApp("/");

    const fresh = await row("New arrivals");
    await waitFor(() => expect(namesIn(fresh)).toEqual(["tent", "shawl"]));
    expect(namesIn(await row("Popular right now"))).toEqual(["lamp", "kettle"]);
    expect(namesIn(await row("Real deals"))).toEqual(["boots"]);
  });

  it("tell of handicrafts from Nepal as a story, with nothing shown above", async () => {
    const made = (id: string) => ({ ...product(id), is_local_product: true });
    const bowl = made("local-artisan-handmade-tibetan-singing-bowl-5-inch");
    const crafts = [product("import"), ...["lamp", "topi", "paper", "felt"].map(made), bowl];
    mockApi({
      ...rows,
      "GET /api/v1/categories": () =>
        json([{ slug: "nepali-handicrafts", name_en: "Nepali Handicrafts", children: [] }]),
      "GET /api/v1/products": (req) =>
        new URL(req.url).searchParams.get("category") === "nepali-handicrafts"
          ? page(crafts)
          : page(["topi", "tent"].map(product)),
    });
    renderApp("/");

    const story = await row("Made in Nepal");
    const links = within(story)
      .getAllByRole("link")
      .map((a) => a.getAttribute("href"));
    // The best photo leads. The lamp is in the popular row, and the import is not from Nepal.
    expect(links).toEqual([
      "/products/" + bowl.slug,
      "/products/topi",
      "/products/paper",
      "/products/felt",
      "/c/nepali-handicrafts",
    ]);
    await waitFor(async () => expect(namesIn(await row("New arrivals"))).toEqual(["tent"]));
  });

  it("ask for new arrivals from every category in turn", async () => {
    const { requests } = mockApi(rows);
    renderApp("/");
    await row("New arrivals");

    // The top rated list only stands in for the popular one, which has come: nobody asks for it.
    expect(sortsAsked(requests)).toEqual(["varied"]);
  });

  it("share one request for the deals with the banner", async () => {
    const { requests } = mockApi(rows);
    renderApp("/");
    await waitFor(async () =>
      expect(namesIn(await row("New arrivals"))).toEqual(["tent", "shawl"]),
    );

    const asked = requests.filter((r) => new URL(r.url).pathname === "/api/v1/deals");
    expect(asked).toHaveLength(1);
  });

  it("leave out what a paid row further down shows", async () => {
    const creative = { brand: "Patan Mart", headline: "Warm things", cta: "Go", href: "/x" };
    mockApi({
      ...rows,
      "GET /api/v1/ads/home": () =>
        json({
          ...NO_ADS,
          brand_row: {
            creative: { ...creative, sub: "", audience: "", token: "t", bg: "#fff", fg: "#000" },
            shop_slug: "patan-mart",
            products: ["kettle", "boots", "shawl"].map(product),
          },
        }),
    });
    renderApp("/");

    const fresh = await row("New arrivals");
    await waitFor(() => expect(namesIn(fresh)).toEqual(["tent"]));
    expect(namesIn(await row("Popular right now"))).toEqual(["lamp"]);
    expect(screen.queryByRole("region", { name: "Real deals" })).toBeNull();
  });

  it("wait for the rows above, so that no card is taken away again", async () => {
    let answerDeals = () => {};
    const deals = new Promise<void>((resolve) => (answerDeals = resolve));
    mockApi({ ...rows, "GET /api/v1/deals": () => deals.then(rows["GET /api/v1/deals"]) });
    renderApp("/");

    const popular = await row("Popular right now");
    await waitFor(() => expect(namesIn(popular)).toEqual(["lamp", "kettle"]));
    expect(namesIn(await row("New arrivals"))).toEqual([]);

    answerDeals();
    await waitFor(async () =>
      expect(namesIn(await row("New arrivals"))).toEqual(["tent", "shawl"]),
    );
  });

  it("show new arrivals also when the deals can't be loaded", async () => {
    mockApi({ ...rows, "GET /api/v1/deals": () => json({ detail: "down" }, 503) });
    renderApp("/");

    const fresh = await row("New arrivals");
    await waitFor(() => expect(namesIn(fresh)).toEqual(["boots", "tent", "shawl"]), {
      timeout: 5000,
    });
    expect(screen.queryByRole("region", { name: "Real deals" })).toBeNull();
  });
});
