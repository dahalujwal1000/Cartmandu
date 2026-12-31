import {
  expect,
  test,
  type Browser,
  type Locator,
  type Page,
} from "@playwright/test";

import { checkAccessibility } from "./support";

/**
 * The shop on a phone (R87; DESIGN.md, Phones): what only a real browser can tell. Nothing makes the
 * page scroll sideways, products are on the first screen, no bar hides anything, and every button is
 * big enough for a thumb. A real phone still has to show the keyboard and how swiping feels.
 */
const PRODUCT =
  "/products/amazon-basics-bookshelf-speakers-with-active-speaker-40w";
const OTHER_PRODUCT =
  "/products/local-artisan-decorative-khukuri-10-inch-with-sheath";
const LISTS = ["/products", "/c/home-lifestyle", "/deals", "/gifts/dashain"];
const PAGES = ["/", "/categories", ...LISTS, PRODUCT, "/cart", "/login"];

const PHONES = [
  { name: "a very small phone", width: 320, height: 568, language: "en" },
  {
    name: "a very small phone in Nepali",
    width: 320,
    height: 568,
    language: "ne",
  },
  { name: "a small phone", width: 360, height: 640, language: "en" },
  { name: "a small phone in Nepali", width: 360, height: 640, language: "ne" },
  { name: "a usual phone", width: 412, height: 800, language: "en" },
  { name: "a phone held sideways", width: 740, height: 360, language: "ne" },
];
type Phone = (typeof PHONES)[number];

/** The least that a thumb hits well (DESIGN.md, Layout). */
const THUMB = 44;

async function open(browser: Browser, phone: Phone): Promise<Page> {
  const context = await browser.newContext({
    ...test.info().project.use,
    viewport: { width: phone.width, height: phone.height },
    screen: { width: phone.width, height: phone.height },
    reducedMotion: "reduce",
  });
  await context.addInitScript(
    (language) => localStorage.setItem("tcn.language", language),
    phone.language,
  );
  return context.newPage();
}

async function visit(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await expect(page.locator("main h1").first()).toBeVisible();
  await page.waitForLoadState("networkidle");
}

/** Where the bar at the bottom begins: the tabs, or what the page has instead or above them. */
const barTop = (page: Page) =>
  page.evaluate(() => {
    const tops = [...document.querySelectorAll(".phone-tabs, .page-actions")]
      .map((bar) => bar.getBoundingClientRect())
      .filter((box) => box.height > 0)
      .map((box) => box.top);
    return Math.min(innerHeight, ...tops);
  });

/** Buttons and fields smaller than a thumb, with the room a `::before` adds around small words.
 * Links inside a sentence may be as high as their line. */
const tooSmall = (page: Page) =>
  page.evaluate((least) => {
    const controls = document.querySelectorAll<HTMLElement>(
      "button, select, input:not([type=checkbox], [type=radio], [type=hidden]), nav a, a[class*=btn-]",
    );
    return (
      [...controls]
        .filter((el) => el.checkVisibility({ visibilityProperty: true }))
        .map((el) => {
          const { width, height } = el.getBoundingClientRect();
          const room = getComputedStyle(el, "::before");
          const around = (a: string, b: string) =>
            room.position === "absolute" && room.content !== "none"
              ? Math.max(0, -parseFloat(a) - parseFloat(b))
              : 0;
          return {
            el,
            box: {
              width: width + around(room.left, room.right),
              height: height + around(room.top, room.bottom),
            },
          };
        })
        .filter(({ box }) => box.width > 1 && box.height > 1) // not one only for screen readers
        // A link in the footer is only as wide as its word.
        .filter(
          ({ el, box }) =>
            box.height < least - 0.5 ||
            (box.width < least - 0.5 && !el.matches("footer a")),
        )
        .map(
          ({ el, box }) =>
            `${el.getAttribute("aria-label") ?? el.textContent?.trim()} ${Math.round(box.width)}×${Math.round(box.height)}`,
        )
    );
  }, THUMB);

/** Products are to be seen without scrolling, and a product's price together with its photo. */
async function checkFirstScreen(page: Page, phone: Phone, path: string) {
  const bar = await barTop(page);
  const box = async (selector: string) =>
    (await page.locator(selector).first().boundingBox())!;
  if (LISTS.includes(path)) {
    // Found by its link: a copy of the project without the photo files (CI) shows placeholders.
    const card = await box('main ul:has(> li a[href^="/products/"]) > li');
    // On the smallest screens half a photo is enough to see that there are products.
    const part = phone.width < 360 ? 0.5 : 1;
    expect
      .soft(card.y + card.width * part, `${path}: the first photo`)
      .toBeLessThanOrEqual(bar);
  }
  if (path === PRODUCT) {
    expect
      .soft(
        (await box(".photo-first")).width,
        "the photo is as wide as the phone",
      )
      .toBe(phone.width);
    const price = await box("main .money");
    expect.soft(price.y + price.height, "the price").toBeLessThanOrEqual(bar);
  }
}

for (const phone of PHONES) {
  test(`${phone.name}: pages fit, start with products and end above the bar`, async ({
    browser,
  }) => {
    const page = await open(browser, phone);
    for (const path of PAGES) {
      await visit(page, path);
      if (phone.height > phone.width) await checkFirstScreen(page, phone, path);
      expect
        .soft(
          await page.evaluate(() => document.documentElement.scrollWidth),
          `${path} is not wider than the screen`,
        )
        .toBeLessThanOrEqual(phone.width);
      expect
        .soft(await tooSmall(page), `${path}: too small to tap`)
        .toEqual([]);

      const footerEnd = await page.evaluate(() => {
        scrollTo(0, document.body.scrollHeight);
        const words = document.querySelectorAll("footer :is(a, summary, p)");
        return Math.max(
          ...[...words].map((el) => el.getBoundingClientRect().bottom),
        );
      });
      expect
        .soft(footerEnd, `${path}: the footer ends above the bar`)
        .toBeLessThanOrEqual((await barTop(page)) + 0.5);
    }
    await page.context().close();
  });
}

test("rows on the home page are swiped, and show that there is more", async ({
  browser,
}) => {
  const page = await open(browser, PHONES[2]);
  await visit(page, "/");
  const row = page.locator('section[aria-labelledby="new-heading"] .swipe-row');
  await row.scrollIntoViewIfNeeded();
  const [second, third] = [1, 2].map((n) => row.locator(":scope > li").nth(n));
  const [whole, peek] = [
    (await second.boundingBox())!,
    (await third.boundingBox())!,
  ];
  expect(whole.x + whole.width).toBeLessThan(360);
  expect(peek.x).toBeLessThan(360 - 16); // enough of it to be seen
  expect(peek.x + peek.width).toBeGreaterThan(360);
  await row.evaluate((ul) => ul.scrollTo({ left: ul.scrollWidth }));
  await expect(row.locator(":scope > li").last()).toBeInViewport({
    ratio: 0.5,
  });
  expect(await page.evaluate(() => scrollX)).toBe(0);
  await page.context().close();
});

test("the bars at the bottom never cover each other or what was just said", async ({
  browser,
}) => {
  const page = await open(browser, PHONES[2]);
  for (const product of [PRODUCT, OTHER_PRODUCT]) {
    await visit(page, product);
    const buttons = page.locator(".page-actions").getByRole("button");
    await expect(buttons).toHaveText(["Buy now", "Add to cart"]);
    await buttons.last().click();
    await expect(page.getByText("Added to your cart.")).toBeInViewport();
  }
  await page.getByRole("link", { name: "Cart, 2 items" }).click();

  const checkout = page.getByRole("link", { name: /^Proceed to checkout/ });
  await expect(checkout).toBeVisible();
  await checkAccessibility(page, "the cart with both bars");
  await page
    .getByRole("button", { name: /^Remove/ })
    .first()
    .click();
  const undo = page.getByRole("button", { name: "Undo" });
  await expect(undo).toBeInViewport({ ratio: 1 });
  const place = async (locator: Locator) => (await locator.boundingBox())!;
  const [message, button, tabs] = [
    await place(undo),
    await place(checkout),
    await place(page.getByRole("navigation", { name: "Shopping" })),
  ];
  expect(message.y + message.height).toBeLessThan(button.y);
  expect(button.y + button.height).toBeLessThanOrEqual(tabs.y);
  await page.context().close();
});

test("the number on the cart tab never covers its word", async ({
  browser,
}) => {
  for (const phone of [PHONES[0], PHONES[4], PHONES[5]]) {
    const page = await open(browser, phone);
    await page.route("**/api/v1/cart", async (route) => {
      const response = await route.fetch();
      await route.fulfill({
        response,
        json: { ...(await response.json()), item_count: 120 },
      });
    });
    await visit(page, "/");
    const tab = page.locator('.phone-tabs a[href="/cart"]');
    const number = (await tab.locator("span[aria-hidden]").boundingBox())!;
    const word = await tab.evaluate((link) => {
      const range = document.createRange();
      range.selectNode(link.firstChild!);
      return range.getBoundingClientRect().toJSON() as DOMRect;
    });
    const apart =
      number.x + number.width <= word.left ||
      number.y + number.height <= word.top ||
      number.x >= word.right;
    expect(apart, phone.name).toBe(true);
    await page.context().close();
  }
});

test("on the page of all categories the next one is always one tap away", async ({
  browser,
}) => {
  const page = await open(browser, PHONES[2]);
  await visit(page, "/categories?in=books-stationery");
  const rail = page.getByRole("navigation", { name: "All categories" });
  const chosen = rail.locator("[aria-current]");
  // It is near the end of the rail, which has moved there.
  await expect(chosen).toHaveText("Books & Stationery");
  await expect(chosen).toBeInViewport({ ratio: 0.5 });

  await page.evaluate(() => scrollTo(0, document.body.scrollHeight / 3));
  const last = rail.getByRole("link", { name: "All products" });
  await last.scrollIntoViewIfNeeded();
  const box = (await last.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(await barTop(page));

  await last.tap();
  await expect(
    page.getByRole("region", { name: "All products" }),
  ).toBeVisible();
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await page.context().close();
});

test("the phone's own pages pass axe in both languages", async ({
  browser,
}) => {
  for (const phone of [PHONES[2], PHONES[3]]) {
    const page = await open(browser, phone);
    for (const path of ["/", "/categories", "/c/home-lifestyle", PRODUCT]) {
      await visit(page, path);
      await checkAccessibility(page, `${path} (${phone.language})`);
    }
    await page.context().close();
  }
});

test("English pages do not load the Nepali font for the footer's language link", async ({
  browser,
}) => {
  const page = await open(browser, PHONES[2]);
  const fonts: string[] = [];
  page.on("request", (request) => {
    if (request.resourceType() === "font") fonts.push(request.url());
  });
  await visit(page, "/products");
  await expect(page.locator("footer [lang=ne]")).toHaveCount(1);
  expect(fonts.length).toBeGreaterThan(0);
  expect(fonts.filter((url) => url.includes("devanagari"))).toEqual([]);
  await page.context().close();
});

test("an arrow leads to the parts of a category that are hidden", async ({
  browser,
}) => {
  const page = await open(browser, PHONES[4]!);
  await visit(page, "/c/home-lifestyle");
  const parts = page.locator(".chip-row > li");
  await expect(parts.last()).not.toBeInViewport({ ratio: 1 });
  const more = page.locator("[data-side=after] button");
  for (let i = 0; i < 5 && (await more.isVisible()); i++) {
    await more.click();
    await page.waitForTimeout(100);
  }
  await expect(more).toBeHidden();
  await expect(parts.last()).toBeInViewport({ ratio: 1 });
  await expect(page.locator("[data-side=before] button")).toBeVisible();
  await page.context().close();
});
