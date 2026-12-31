import { expect, test } from "@playwright/test";

/** The most common laptop screen: Women, Men and Kids can be read without scrolling (DESIGN.md). */
for (const language of ["en", "ne"]) {
  test(`the three departments are on the first screen of a laptop (${language})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.addInitScript(
      (chosen) => localStorage.setItem("tcn.language", chosen),
      language,
    );
    await page.goto("/");
    for (const slug of ["womens-fashion", "mens-fashion", "kids-fashion"]) {
      const tile = page.locator(`main a[href="/c/${slug}"]:has(img)`).first();
      await expect(tile.locator("img")).toBeInViewport({ ratio: 1 });
      await expect(tile.locator("span").first()).toBeInViewport({ ratio: 1 });
    }
  });
}
