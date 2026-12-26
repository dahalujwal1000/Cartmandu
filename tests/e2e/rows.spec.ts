import { expect, type Locator, type Page, test } from "@playwright/test";

import { sellerEmail, signIn } from "./support";

/**
 * How many products stand in a row at a screen's width, and that no row is left with empty
 * places (DESIGN.md, Layout). Only a real browser can tell: the grid depends on the room it has.
 */
const SCREENS = [
  { name: "phone", width: 390, height: 844, filtered: 2, full: 2 },
  { name: "laptop", width: 1366, height: 768, filtered: 4, full: 5 },
  { name: "big screen", width: 1920, height: 1080, filtered: 5, full: 6 },
];

/** The number of cards in each row of a list, from their places on the page. */
async function rows(list: Locator): Promise<number[]> {
  await expect(list.locator(":scope > li").first()).toBeVisible();
  return list.evaluate((ul) => {
    const count = new Map<number, number>();
    for (const li of ul.children) {
      const box = li.getBoundingClientRect();
      if (box.width)
        count.set(
          Math.round(box.top),
          (count.get(Math.round(box.top)) ?? 0) + 1,
        );
    }
    return [...count.values()];
  });
}

const cards = (page: Page) => page.locator("main ul:has(> li img)");
const section = (page: Page, heading: string) =>
  page.locator(`section[aria-labelledby="${heading}"] ul`);

for (const screen of SCREENS) {
  test(`${screen.name}: products fill whole rows of ${screen.filtered} and ${screen.full}`, async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: screen.width, height: screen.height },
      baseURL: test.info().project.use.baseURL,
    });
    const page = await context.newPage();
    const fullRowsOf = async (list: Locator, columns: number) => {
      const found = await rows(list);
      expect(found.length).toBeGreaterThan(0);
      expect(new Set(found)).toEqual(new Set([columns]));
    };

    await page.goto("/products");
    await fullRowsOf(cards(page).first(), screen.filtered);

    await page.goto("/c/home-lifestyle");
    await fullRowsOf(section(page, "new-arrivals"), screen.filtered);

    await page.goto("/");
    await fullRowsOf(section(page, "picked-heading"), screen.full);
    // One row to swipe on a phone; its number of cards is not a number of columns.
    if (screen.width >= 640)
      await fullRowsOf(section(page, "new-heading"), screen.full);
    else expect(await rows(section(page, "new-heading"))).toEqual([4]);

    await page.goto("/gifts/dashain");
    await fullRowsOf(page.getByRole("list", { name: "Gifts" }), screen.full);

    // Deals are as many as there are, so only its first row must be full.
    await page.goto("/deals");
    expect((await rows(cards(page).first()))[0]).toBe(screen.full);

    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(screen.width);
    await context.close();
  });
}

/** The width of the page's three parts: header, content and footer. */
async function widths(page: Page) {
  await expect(page.locator("header, footer").first()).toBeVisible();
  return page.evaluate(() => {
    const of = (selector: string) =>
      Math.round(
        document.querySelector(selector)?.getBoundingClientRect().width ?? 0,
      );
    return [of("body header > .mx-auto"), of("main"), of("footer > .mx-auto")];
  });
}

test("big screen: the header keeps its width, and pages to read or pay on stay narrow", async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    baseURL: test.info().project.use.baseURL,
  });
  const page = await context.newPage();
  for (const path of [
    "/products",
    "/c/home-lifestyle",
    "/deals",
    "/gifts/dashain",
  ]) {
    await page.goto(path);
    expect(await widths(page), path).toEqual([1440, 1440, 1440]);
  }
  for (const path of ["/cart", "/help", "/login", "/nothing-here"]) {
    await page.goto(path);
    expect(await widths(page), path).toEqual([1440, 1180, 1440]);
  }
  // Staff keep the narrow frame on their own pages, and see the shop as shoppers do.
  await signIn(page, sellerEmail("Kathmandu Gadget Hub"));
  await page.goto("/seller/orders");
  expect(await widths(page)).toEqual([1180, 1180, 1180]);
  await page.goto("/products");
  expect(await widths(page)).toEqual([1440, 1440, 1440]);
  await context.close();
});
