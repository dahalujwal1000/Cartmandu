import { expect, it, vi } from "vitest";

it("restores the document language when the storefront opens in Nepali", async () => {
  // Simulate a full page reload after the shopper used the language switch.
  document.documentElement.lang = "en";
  localStorage.setItem("tcn.language", "ne");
  vi.resetModules();
  const { default: i18n } = await import("../i18n");
  expect(document.documentElement.lang).toBe("ne");
  expect(i18n.t("home.hero.gifts")).toBe("नेपालका उपहार");
  await i18n.changeLanguage("en");
  expect(document.documentElement.lang).toBe("en");
  expect(localStorage.getItem("tcn.language")).toBe("en");
});
