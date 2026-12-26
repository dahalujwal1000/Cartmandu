import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import i18n from "../i18n";
import { festivalWhen } from "../features/sales/festivalText";
import { festivalFor } from "../features/sales/festivalCalendar";
import { json, mockApi, NO_ADS, problem } from "./mockApi";
import { renderApp } from "./renderApp";
import { windowOf } from "./windowOf";

/** The festival on the home page (ADR 0038): its greeting and day in the hero, and a shelf of
 * things for it that says until when to order. */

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
    image: null as Record<string, string> | null,
    rating_average: null,
    rating_count: 0,
  };
}
const pick = (id: string, order_by: string | null = "2026-12-22") => ({
  product: product(id),
  offer_id: "offer-" + id,
  order_by,
});
const SALE = {
  id: "e1",
  slug: "winter-sale",
  name_en: "Winter Sale",
  name_ne: null,
  starts_at: "2026-12-19T00:00:00Z",
  ends_at: "2026-12-23T00:00:00Z",
  status: "running",
  theme: "classic",
  available_offers: 3,
};

/** The same gift when it is too late: with the day it should be there. */
const late = (id: string) => ({ ...pick(id, null), arrives: "2026-12-29" });

/** A shop in this look with these things on its shelf. */
function shop(look: string, items: ReturnType<typeof pick>[], routes = {}) {
  const picks = vi.fn((request: Request) => {
    const district = new URL(request.url).searchParams.get("district") ?? "Kathmandu";
    return json({ district, items });
  });
  const api = mockApi({
    "GET /api/v1/festival/look": () => json({ look }),
    "GET /api/v1/festival/picks": picks,
    ...routes,
  });
  const asked = () =>
    picks.mock.calls.map(([request]) => Object.fromEntries(new URL(request.url).searchParams));
  return { ...api, picks, asked };
}

const hero = () => screen.getByRole("region", { name: "Featured collection" });
const shelf = (name = "For Christmas") => screen.findByRole("region", { name });
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

// Five days before Christmas, in the evening in Kathmandu.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-20T14:00:00Z") });
  localStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("the festival's greeting in the hero", () => {
  it("greets the shopper, says when the festival is and leads to the shelf", async () => {
    shop("calendar", [pick("star-lamp")]);
    renderApp("/");
    const greeting = await within(hero()).findByRole("heading", { name: "Merry Christmas" });
    expect(greeting).toBeVisible();
    expect(within(hero()).getByText("It's on Fri 25 Dec.")).toBeVisible();
    expect(hero().querySelector('[data-festival="christmas"]')).not.toBeNull();
    const ideas = within(hero()).getByRole("link", { name: "See ideas for Christmas" });
    const heading = within(await shelf()).getByRole("heading", { name: "For Christmas" });
    expect(ideas).toHaveAttribute("href", "#" + heading.id);
  });

  it("greets in Nepali", async () => {
    await i18n.changeLanguage("ne");
    try {
      shop("dashain", []);
      renderApp("/");
      expect(await screen.findByRole("heading", { name: "दशैँको शुभकामना" })).toBeVisible();
    } finally {
      await i18n.changeLanguage("en");
    }
  });

  it("shows real gifts with their prices, none of them on the shelf too", async () => {
    windowOf(1100);
    try {
      const photo = { url: "/p.jpg", thumb: "/p-thumb.jpg", alt: "", source: "own" };
      const items = Array.from({ length: 12 }, (_, n) => pick(`gift-${n}`)).map((g, n) => ({
        ...g,
        product: { ...g.product, image: { ...photo, thumb: `/p${n}.jpg` } },
      }));
      shop("calendar", items);
      renderApp("/");
      const gift = await within(hero()).findByRole("link", { name: /^gift 8/ });
      expect(gift).toHaveAttribute("href", "/products/gift-8?offer=offer-gift-8");
      expect(gift).toHaveTextContent("Rs. 1,200");
      expect(within(hero()).getAllByRole("link", { name: /^gift / })).toHaveLength(2);
      expect(within(await shelf()).getAllByRole("listitem")).toHaveLength(8);
      expect(screen.getAllByRole("link", { name: /^gift 8/ })).toHaveLength(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("greets for both festivals of one day and leads to the gifts of the next", async () => {
    // Gyalpo Lhosar and Eid al-Fitr: today, so what is ordered now can only be there for Holi.
    vi.setSystemTime(new Date("2027-03-09T06:00:00Z"));
    shop("calendar", [], {
      "GET /api/v1/festival/gifts": () =>
        json({
          district: "Kathmandu",
          items: [late("tea-set")],
          total: 1,
          people: [],
          budgets: [],
        }),
    });
    renderApp("/");
    expect(await within(hero()).findByRole("heading", { name: "Eid Mubarak" })).toBeVisible();
    expect(within(hero()).getByText("Happy Lhosar")).toBeVisible();
    const section = await screen.findByRole("region", { name: "Still looking for a gift?" });
    const links = within(section)
      .getAllByRole("link", { name: /gifts$/ })
      .map((link) => link.getAttribute("href"));
    expect(links).toEqual(["/gifts/eid", "/gifts/losar", "/gifts/holi"]);
  });

  it("leads to all products while the shelf has nothing", async () => {
    shop("calendar", []);
    renderApp("/");
    const start = await within(hero()).findByRole("link", { name: "Start shopping" });
    expect(start).toHaveAttribute("href", "/products");
    expect(screen.queryByRole("region", { name: "For Christmas" })).toBeNull();
  });

  it("puts a running sale first and greets above its name", async () => {
    shop("calendar", [], { "GET /api/v1/sales/current": () => json([SALE]) });
    renderApp("/");
    expect(await within(hero()).findByRole("heading", { name: "Winter Sale" })).toBeVisible();
    expect(within(hero()).getByText("Merry Christmas")).toBeVisible();
  });

  it("does not greet on the banner of another festival's sale", async () => {
    const tihar = { ...SALE, name_en: "Tihar Sale", theme: "tihar" };
    shop("calendar", [], { "GET /api/v1/sales/current": () => json([tihar]) });
    renderApp("/");
    expect(await within(hero()).findByRole("heading", { name: "Tihar Sale" })).toBeVisible();
    expect(screen.queryByText("Merry Christmas")).toBeNull();
  });

  it("gives a running sale with nothing to buy no banner", async () => {
    const empty = { ...SALE, available_offers: 0 };
    const sales = vi.fn(() => json([empty]));
    shop("calendar", [], { "GET /api/v1/sales/current": sales });
    renderApp("/");
    await waitFor(() => expect(sales).toHaveBeenCalled());
    await settle();
    expect(within(hero()).getByRole("heading", { name: "Merry Christmas" })).toBeVisible();
    expect(screen.queryByText("Winter Sale")).toBeNull();
  });
});

describe("when a festival is", () => {
  const says = (look: Parameters<typeof festivalFor>[0], today: string, language = "en") =>
    festivalWhen(festivalFor(look, today)!, today, i18n.getFixedT(language), language);

  it.each([
    ["christmas", "2026-12-20", "It's on Fri 25 Dec."],
    ["christmas", "2026-12-25", "It's today."],
    ["dashain", "2027-09-20", "It begins on Thu 30 Sept."],
    ["dashain", "2027-10-03", "It lasts until Tue 12 Oct."],
    // The moon decides, so no promise of a day.
    ["eid", "2027-03-01", "Expected around Tue 9 Mar."],
    ["eid", "2027-03-10", "Expected around Tue 9 Mar."],
    // Too far away to name a day.
    ["holi", "2026-12-20", "From sellers across Nepal."],
  ] as const)("%s on %s", (look, today, text) => {
    expect(says(look, today)).toBe(text);
  });

  it("says it in Nepali", () => {
    expect(says("christmas", "2026-12-20", "ne")).toBe("डिसेम्बर २५, शुक्र");
  });
});

describe("the festival's shelf", () => {
  it("shows things that can arrive in time and until when to order each", async () => {
    const { asked } = shop("calendar", [
      pick("star-lamp"),
      pick("red-blanket", "2026-12-20"),
      pick("tea-set"),
    ]);
    renderApp("/");
    const section = await shelf();
    const lamp = await within(section).findByRole("link", { name: "star lamp" });
    // The date is for this seller's offer, so the product opens on it.
    expect(lamp).toHaveAttribute("href", "/products/star-lamp?offer=offer-star-lamp");
    expect(within(section).getAllByText("Order by Tue 22 Dec")).toHaveLength(2);
    expect(within(section).getByText("Order today")).toBeVisible();
    // The day before the festival; to Kathmandu until the shopper names their own district.
    expect(asked()).toHaveLength(1);
    expect(asked()[0]).toMatchObject({
      theme: "christmas",
      by: "2026-12-24",
      district: "Kathmandu",
    });
    expect(section).toHaveTextContent(
      "Order by the date on each product and it should reach Kathmandu by Thu 24 Dec.",
    );
    expect(within(section).getByRole("combobox", { name: "Deliver to" })).toHaveValue("Kathmandu");
  });

  it("asks again for the district the shopper picks, and remembers it", async () => {
    const { asked } = shop("calendar", [pick("star-lamp")]);
    const user = userEvent.setup();
    renderApp("/");
    const select = within(await shelf()).getByRole("combobox", { name: "Deliver to" });
    await within(select).findByRole("option", { name: "Kaski" });
    await user.selectOptions(select, "Kaski");
    expect(select).toHaveValue("Kaski");
    await waitFor(() => expect(asked().at(-1)).toMatchObject({ district: "Kaski" }));
    expect(await screen.findByText(/should reach Kaski by Thu 24 Dec/)).toBeVisible();
    expect(localStorage.getItem("cartmandu.deliveryDistrict")).toBe("Kaski");
  });

  it("says when gifts should reach a district that nothing reaches in time", async () => {
    shop("calendar", [], {
      "GET /api/v1/festival/picks": (request: Request) => {
        const district = new URL(request.url).searchParams.get("district");
        return json({
          district: district ?? "Kathmandu",
          items: district === "Gorkha" ? [] : [pick("star-lamp")],
        });
      },
      "GET /api/v1/festival/gifts": () =>
        json({
          district: "Gorkha",
          items: [late("tea-set")],
          total: 1,
          people: [],
          budgets: [],
        }),
    });
    const user = userEvent.setup();
    renderApp("/");
    const select = within(await shelf()).getByRole("combobox", { name: "Deliver to" });
    await within(select).findByRole("option", { name: "Gorkha" });
    await user.selectOptions(select, "Gorkha");
    expect(
      await screen.findByText(/^It is too late for a gift to reach Gorkha before Christmas\./),
    ).toBeVisible();
    expect(await screen.findByText("Should arrive by Tue 29 Dec")).toBeVisible();
    expect(screen.getByRole("combobox", { name: "Deliver to" })).toHaveValue("Gorkha");
  });

  it("helps on the day itself: gifts with the day they should arrive", async () => {
    vi.setSystemTime(new Date("2026-12-25T06:00:00Z"));
    const gifts = vi.fn<(request: Request) => Response>(() =>
      json({
        district: "Kathmandu",
        items: [late("star-lamp")],
        total: 1,
        people: [],
        budgets: [],
      }),
    );
    const { picks } = shop("calendar", [], { "GET /api/v1/festival/gifts": gifts });
    renderApp("/");
    expect(await within(hero()).findByText("It's today.")).toBeVisible();
    const section = await shelf("Still looking for a gift?");
    expect(await within(section).findByRole("link", { name: "star lamp" })).toBeVisible();
    expect(within(section).getByText("Should arrive by Tue 29 Dec")).toBeVisible();
    expect(within(hero()).getByText("Still looking for a gift?")).toBeVisible();
    const see = within(hero()).getByRole("link", { name: "See gifts" });
    expect(see).toHaveAttribute("href", "#festival-ideas");
    // Nothing can be there in time, so that is not asked.
    expect(picks).not.toHaveBeenCalled();
    expect(new URL(gifts.mock.calls[0]![0].url).searchParams.has("by")).toBe(false);
  });

  it("does the same a day before, when nothing can be there in time any more", async () => {
    vi.setSystemTime(new Date("2026-12-24T06:00:00Z"));
    shop("calendar", [], {
      "GET /api/v1/festival/gifts": () =>
        json({
          district: "Kathmandu",
          items: [late("star-lamp")],
          total: 1,
          people: [],
          budgets: [],
        }),
    });
    renderApp("/");
    const section = await shelf("Still looking for a gift?");
    expect(await within(section).findByText("Should arrive by Tue 29 Dec")).toBeVisible();
  });

  it("is a row to swipe on a phone, with the way to all gifts beside its name", async () => {
    windowOf(360);
    try {
      shop(
        "calendar",
        Array.from({ length: 6 }, (_, n) => pick(`gift-${n}`)),
      );
      renderApp("/");
      const ideas = within(await shelf());
      const row = (await ideas.findByRole("link", { name: "gift 0" })).closest("ul")!;
      expect(row).toHaveClass("swipe-row");
      expect(within(row).getAllByRole("listitem")).toHaveLength(4);
      const all = ideas.getAllByRole("link", { name: "See all gifts" });
      expect(all).toHaveLength(1);
      expect(all[0]!.compareDocumentPosition(row)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("leads to all the festival's gifts", async () => {
    shop("calendar", [pick("star-lamp")]);
    renderApp("/");
    const all = await within(await shelf()).findByRole("link", { name: "See all gifts" });
    expect(all).toHaveAttribute("href", "/gifts/christmas");
  });

  it("shows ideas without dates for a festival that is far off", async () => {
    const { asked } = shop("holi", [pick("colour-set", null)]);
    renderApp("/");
    const section = await shelf("For Holi");
    expect(await within(section).findByRole("link", { name: "colour set" })).toBeVisible();
    expect(asked().at(-1)).toMatchObject({ theme: "holi" });
    expect(asked().at(-1)).not.toHaveProperty("by");
    expect(section).not.toHaveTextContent(/order/i);
    expect(within(section).queryByRole("combobox")).toBeNull();
  });

  it("names Tika as the day Dashain's things are needed by", async () => {
    vi.setSystemTime(new Date("2027-09-20T06:00:00Z"));
    const { asked } = shop("calendar", [pick("new-kurta", "2027-10-06")]);
    renderApp("/");
    expect(await shelf("For Dashain")).toHaveTextContent("by Sat 9 Oct, the day before Tika.");
    expect(asked()[0]).toMatchObject({ theme: "dashain", by: "2027-10-09" });
  });

  it("shows no product twice on the page", async () => {
    const list = ["star-lamp", "red-blanket", "tea-set", "wool-socks"].map((id) => product(id));
    shop("calendar", [pick("star-lamp"), pick("tea-set")], {
      // The tea set is a paid placement further down: it stays there, and off the shelf.
      "GET /api/v1/ads/home": () =>
        json({
          ...NO_ADS,
          sponsored: [{ product: list[2], brand: "Patan Mart", audience: "everyone", token: "t1" }],
        }),
      "GET /api/v1/recommendations": () => problem(503, "unavailable"),
      "GET /api/v1/products": () => json({ items: list, next_cursor: null }),
    });
    renderApp("/");
    const section = await shelf();
    expect(await within(section).findByRole("link", { name: "star lamp" })).toBeVisible();
    expect(within(section).queryByRole("link", { name: "tea set" })).toBeNull();
    const popular = await screen.findByRole("region", { name: "Popular right now" });
    expect(await within(popular).findByRole("link", { name: "red blanket" })).toBeVisible();
    expect(within(popular).getByRole("link", { name: "tea set" })).toBeVisible();
    await waitFor(() => expect(screen.getAllByRole("link", { name: "star lamp" })).toHaveLength(1));
  });

  it("is not there, nor asked for, in the shop's own look", async () => {
    const { picks, requests } = shop("classic", [pick("star-lamp")]);
    localStorage.setItem("cartmandu.look", "classic");
    renderApp("/");
    await waitFor(() => expect(requests.some((r) => r.url.includes("/festival/look"))).toBe(true));
    await settle();
    expect(picks).not.toHaveBeenCalled();
    expect(screen.queryByRole("region", { name: /^For / })).toBeNull();
  });
});
