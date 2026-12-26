import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import i18n from "../i18n";
import { json, mockApi, problem } from "./mockApi";
import { renderApp } from "./renderApp";

/** A festival's gifts (ADR 0048): one address for each festival, by person and budget, with the
 * last day to order each. */

function product(id: string, price = 120_000) {
  return {
    id,
    slug: id,
    name_en: id.replaceAll("-", " "),
    name_ne: null,
    brand: null,
    category: { slug: "home-lifestyle", name_en: "Home & Lifestyle", name_ne: null },
    best_price_paisa: price,
    mrp_paisa: null,
    offer_count: 1,
    in_stock: true,
    cod_available: true,
    image: null,
    rating_average: null,
    rating_count: 0,
  };
}
const gift = (id: string, order_by: string | null = "2026-12-22") => ({
  product: product(id),
  offer_id: "offer-" + id,
  order_by,
  arrives: "2026-12-29",
});
const EVERYTHING = { people: ["her", "him", "home"], budgets: [100_000, 200_000] };

/** A shop with these gifts. `inTime`: how many of them can arrive by the day asked for. */
function shop(items: ReturnType<typeof gift>[], { look = "calendar", inTime = items.length } = {}) {
  const gifts = vi.fn((request: Request) => {
    const query = new URL(request.url).searchParams;
    const found = query.has("by") ? items.slice(0, inTime) : items;
    const start = Number(query.get("offset") ?? 0);
    const page = found.slice(start, start + Number(query.get("limit")));
    return json({
      district: query.get("district"),
      items: query.has("by") ? page : page.map((g) => ({ ...g, order_by: null })),
      total: found.length,
      ...(found.length ? EVERYTHING : { people: [], budgets: [] }),
    });
  });
  const api = mockApi({
    "GET /api/v1/festival/look": () => json({ look }),
    "GET /api/v1/festival/gifts": gifts,
  });
  const asked = () =>
    gifts.mock.calls.map(([request]) => Object.fromEntries(new URL(request.url).searchParams));
  return { ...api, gifts, asked };
}
const list = () => screen.findByRole("list", { name: "Gifts" });
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

// Five days before Christmas, in the evening in Kathmandu.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-20T14:00:00Z") });
  localStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("a festival's gift page", () => {
  it("shows gifts that can arrive in time, each with its last day to order", async () => {
    const { asked } = shop([gift("star-lamp"), gift("red-blanket", "2026-12-20")]);
    renderApp("/gifts/christmas");
    expect(await screen.findByRole("heading", { level: 1, name: "Christmas gifts" })).toBeVisible();
    expect(screen.getByText("It's on Fri 25 Dec.")).toBeVisible();
    const cards = await list();
    expect(await within(cards).findByRole("link", { name: "star lamp" })).toHaveAttribute(
      "href",
      "/products/star-lamp?offer=offer-star-lamp",
    );
    expect(within(cards).getByText("Order by Tue 22 Dec")).toBeVisible();
    expect(within(cards).getByText("Order today")).toBeVisible();
    expect(asked()).toEqual([
      { theme: "christmas", by: "2026-12-24", district: "Kathmandu", offset: "0", limit: "12" },
    ]);
    expect(document.title).toBe("Christmas gifts · Cartmandu");
  });

  it("filters by person and budget, and keeps both in the address", async () => {
    const { asked } = shop([gift("star-lamp")]);
    const user = userEvent.setup();
    const { router } = renderApp("/gifts/christmas");
    const who = await screen.findByRole("group", { name: "Who is it for?" });
    // Only people and budgets that have gifts.
    expect(
      within(who)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["Her", "Him", "Home"]);
    const budget = screen.getByRole("group", { name: "Budget" });
    expect(
      within(budget)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["Up to Rs. 1,000", "Up to Rs. 2,000"]);
    await user.click(within(who).getByRole("button", { name: "Her" }));
    await user.click(within(budget).getByRole("button", { name: "Up to Rs. 1,000" }));
    expect(router.state.location.search).toBe("?for=her&max=1000");
    expect(within(who).getByRole("button", { name: "Her" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await waitFor(() =>
      expect(asked().at(-1)).toMatchObject({ who: "her", max_price: "100000", offset: "0" }),
    );
    // Pressed again, a filter comes off.
    await user.click(within(who).getByRole("button", { name: "Her" }));
    expect(router.state.location.search).toBe("?max=1000");
  });

  it("has people and budgets in one row, and starts at the one a shared address chose", async () => {
    vi.spyOn(HTMLElement.prototype, "offsetLeft", "get").mockReturnValue(420);
    shop([gift("star-lamp")]);
    renderApp("/gifts/christmas?max=2000");
    const budget = await screen.findByRole("group", { name: "Budget" });
    const row = budget.closest(".chip-row")!;
    expect(row).toContainElement(screen.getByRole("group", { name: "Who is it for?" }));
    expect(row.scrollLeft).toBeGreaterThan(300);
    vi.restoreAllMocks();
  });

  it("opens a shared address with its filters", async () => {
    const { asked } = shop([gift("star-lamp")]);
    renderApp("/gifts/christmas?for=him&max=2000");
    expect(await screen.findByRole("button", { name: "Him" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(asked()[0]).toMatchObject({ who: "him", max_price: "200000" });
  });

  it("ignores a filter in the address that does not exist", async () => {
    const { asked } = shop([gift("star-lamp")]);
    renderApp("/gifts/christmas?for=dog&max=-5");
    await list();
    expect(asked()[0]).not.toHaveProperty("who");
    expect(asked()[0]).not.toHaveProperty("max_price");
  });

  it("offers a way back when no gift fits", async () => {
    mockApi({
      "GET /api/v1/festival/look": () => json({ look: "calendar" }),
      "GET /api/v1/festival/gifts": (request: Request) => {
        const filtered = new URL(request.url).searchParams.has("who");
        const items = filtered ? [] : [gift("star-lamp")];
        return json({ district: "Kathmandu", items, total: items.length, ...EVERYTHING });
      },
    });
    const user = userEvent.setup();
    renderApp("/gifts/christmas?for=kids");
    expect(await screen.findByText("No gift here fits that person and budget.")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Show all gifts" }));
    expect(await screen.findByRole("link", { name: "star lamp" })).toBeVisible();
  });

  it("brings more gifts below the first ones", async () => {
    const { asked } = shop(Array.from({ length: 15 }, (_, n) => gift(`gift-${n}`)));
    const user = userEvent.setup();
    renderApp("/gifts/christmas");
    expect(within(await list()).getAllByRole("listitem")).toHaveLength(12);
    expect(screen.getByText("15 gifts")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Load more" }));
    await waitFor(() => expect(screen.getAllByText(/^Order by Tue/)).toHaveLength(15));
    expect(asked().at(-1)).toMatchObject({ offset: "12" });
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
  });

  it("asks again for the district the shopper picks", async () => {
    const { asked } = shop([gift("star-lamp")]);
    const user = userEvent.setup();
    renderApp("/gifts/christmas");
    const select = await screen.findByRole("combobox", { name: "Deliver to" });
    await within(select).findByRole("option", { name: "Kaski" });
    await user.selectOptions(select, "Kaski");
    await waitFor(() => expect(asked().at(-1)).toMatchObject({ district: "Kaski" }));
    expect(localStorage.getItem("cartmandu.deliveryDistrict")).toBe("Kaski");
  });

  it("shows when a gift should arrive once nothing can be there in time", async () => {
    const { asked } = shop([gift("star-lamp")], { inTime: 0 });
    renderApp("/gifts/christmas");
    expect(await screen.findByText("Still looking for a gift?")).toBeVisible();
    expect(await screen.findByText("Should arrive by Tue 29 Dec")).toBeVisible();
    expect(asked().map((q) => q.by)).toEqual(["2026-12-24", undefined]);
  });

  it("notices on a shared, filtered page too that it is too late", async () => {
    shop([gift("star-lamp")], { inTime: 0 });
    renderApp("/gifts/christmas?for=her");
    expect(await screen.findByText("Still looking for a gift?")).toBeVisible();
    expect(await screen.findByText("Should arrive by Tue 29 Dec")).toBeVisible();
  });

  it("does not ask what can be in time on the day itself", async () => {
    vi.setSystemTime(new Date("2026-12-25T06:00:00Z"));
    const { asked } = shop([gift("star-lamp")]);
    renderApp("/gifts/christmas");
    expect(await screen.findByText("Should arrive by Tue 29 Dec")).toBeVisible();
    expect(screen.getByText("It's today.")).toBeVisible();
    expect(asked().map((q) => q.by)).toEqual([undefined]);
  });

  it("shows ideas without dates for a festival that is far off", async () => {
    const { asked } = shop([gift("colour-set")]);
    renderApp("/gifts/holi");
    const cards = await list();
    expect(await within(cards).findByRole("link", { name: "colour set" })).toBeVisible();
    expect(cards).not.toHaveTextContent(/order|arrive/i);
    expect(asked()[0]).not.toHaveProperty("by");
    expect(screen.queryByRole("combobox", { name: "Deliver to" })).toBeNull();
  });

  it("wears its own festival, without the moving layer the shop has not put on", async () => {
    shop([gift("colour-set")]);
    renderApp("/gifts/holi");
    await waitFor(() =>
      expect(document.querySelector(".festival-garland")).toHaveAttribute("data-festival", "holi"),
    );
    expect(document.querySelector(".festival-sky")).toBeNull();
  });

  it("leads to the other festivals that are near", async () => {
    shop([gift("star-lamp")]);
    renderApp("/gifts/christmas");
    const others = await screen.findByRole("navigation", { name: "Other festivals near" });
    expect(
      within(others)
        .getAllByRole("link")
        .map((link) => [link.textContent, link.getAttribute("href")]),
    ).toEqual([
      ["Lhosar gifts", "/gifts/losar"],
      ["New Year gifts", "/gifts/new-year"],
    ]);
  });

  it("speaks Nepali", async () => {
    await i18n.changeLanguage("ne");
    try {
      shop([gift("star-lamp")]);
      renderApp("/gifts/christmas");
      expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("क्रिसमसका उपहार");
      expect(await screen.findByRole("button", { name: "घर" })).toBeVisible();
    } finally {
      await i18n.changeLanguage("en");
    }
  });

  it("offers to try again when the gifts do not arrive", async () => {
    let calls = 0;
    mockApi({
      "GET /api/v1/festival/look": () => json({ look: "calendar" }),
      "GET /api/v1/festival/gifts": () =>
        ++calls === 1
          ? problem(503, "unavailable")
          : json({ district: "Kathmandu", items: [gift("star-lamp")], total: 1, ...EVERYTHING }),
    });
    const user = userEvent.setup();
    renderApp("/gifts/christmas");
    await user.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("link", { name: "star lamp" })).toBeVisible();
  });
});

describe("the address of the gifts", () => {
  it("opens the festival the shop wears", async () => {
    shop([gift("star-lamp")]);
    const { router } = renderApp("/gifts");
    await waitFor(() => expect(router.state.location.pathname).toBe("/gifts/christmas"));
  });

  it("opens the next festival when none is near", async () => {
    vi.setSystemTime(new Date("2027-01-12T06:00:00Z"));
    shop([gift("star-lamp")]);
    const { router } = renderApp("/gifts");
    await waitFor(() => expect(router.state.location.pathname).toBe("/gifts/losar"));
  });

  it("says so when there is no such festival", async () => {
    const { gifts } = shop([gift("star-lamp")]);
    renderApp("/gifts/halloween");
    expect(await screen.findByRole("heading", { name: /page/i })).toBeVisible();
    await settle();
    expect(gifts).not.toHaveBeenCalled();
  });
});
