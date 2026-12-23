import i18next from "i18next";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const HERO = "home.hero.gifts";

/** The page as it opens for a reader who chose a language on an earlier visit, or none. */
async function openPage(saved?: string) {
  document.documentElement.lang = "en";
  if (saved) localStorage.setItem("tcn.language", saved);
  vi.resetModules();
  // i18next itself stays between tests: forget the panels' texts that setup.ts asked for.
  i18next.options.ns = ["translation"];
  const { default: i18n, wordsReady } = await import("../i18n");
  await wordsReady;
  return i18n;
}

describe("the language of the shop", () => {
  beforeEach(() => vi.spyOn(console, "warn").mockImplementation(() => undefined));
  afterEach(() => {
    vi.doUnmock("../i18n/ne.json");
    vi.doUnmock("../i18n/en.panels.json");
  });

  it("is restored when the storefront opens in Nepali", async () => {
    const i18n = await openPage("ne");

    expect(document.documentElement.lang).toBe("ne");
    expect(i18n.t(HERO)).toBe("नेपालका उपहार");

    await i18n.changeLanguage("en");
    expect(document.documentElement.lang).toBe("en");
    expect(localStorage.getItem("tcn.language")).toBe("en");
  });

  it("changes in one go: the Nepali words are there before the page says so", async () => {
    const i18n = await openPage();
    expect(i18n.hasResourceBundle("ne", "translation")).toBe(false);
    const seen: string[] = [];
    i18n.on("languageChanged", () => seen.push(i18n.t(HERO)));

    await i18n.changeLanguage("ne");

    expect(seen).toEqual(["नेपालका उपहार"]);
  });

  it("stays readable in English when the Nepali words do not arrive", async () => {
    vi.doMock("../i18n/ne.json", () => {
      throw new Error("offline");
    });

    const i18n = await openPage("ne");

    expect(i18n.t(HERO)).toBe("Gifts from Nepal");
  });

  it("stays English in full when a reader switches without a connection", async () => {
    vi.doMock("../i18n/ne.json", () => {
      throw new Error("offline");
    });
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const i18n = await openPage();
    const { switchLanguage } = await import("../i18n");

    await switchLanguage("ne");

    expect(i18n.language).toBe("en"); // or prices and dates would be in Nepali digits
    expect(document.documentElement.lang).toBe("en");
  });

  it("brings the words of the panels with the first panel", async () => {
    const i18n = await openPage("ne");
    const { seller } = await import("../app/laterPages");
    expect(i18n.exists("seller.finder.find")).toBe(false);

    await seller.fetch();

    expect(i18n.t("seller.finder.find")).toMatch(/[\u0900-\u097F]/);
    await i18n.changeLanguage("en");
    expect(i18n.t("seller.finder.find")).toMatch(/^[A-Z]/);
  });

  it("does not open a panel without its words", async () => {
    vi.doMock("../i18n/en.panels.json", () => {
      throw new Error("offline");
    });
    await openPage();
    const { rider } = await import("../app/laterPages");

    await expect(rider.fetch()).rejects.toThrow("did not arrive");
  });
});
