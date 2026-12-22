import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";

/**
 * Product photos on a phone: swipe, full screen, zoom and Back
 * (docs/superpowers/specs/2026-12-22-product-photos-design.md), and where they stand on a
 * computer. Unit tests cannot cover this: jsdom has no layout and no touch. The photo files are not in git, so every one is answered with
 * a drawn stand-in; the rest is the real stack.
 */
const PRODUCT =
  "/products/amazon-basics-bookshelf-speakers-with-active-speaker-40w"; // five photos
const STAND_IN = `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1000"><path fill="#567" d="M100 100h800v800H100z"/></svg>`;

/** Answers every photo with the stand-in. The set fills with the large ones the page asks for. */
async function drawPhotos(page: Page): Promise<Set<string>> {
  const large = new Set<string>();
  await page.route("**/catalogue/abo/*.webp", (route) => {
    const url = route.request().url();
    if (!url.endsWith("-480.webp")) large.add(url);
    return route.fulfill({ contentType: "image/svg+xml", body: STAND_IN });
  });
  return large;
}

/** A finger that moves sideways across the middle of the screen or of an element. */
async function swipe(
  page: Page,
  from: { x: number; y: number },
  distance: number,
): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const finger = (part: number) => [{ x: from.x + distance * part, y: from.y }];
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: finger(0),
  });
  for (let step = 1; step <= 10; step++) {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: finger(step / 10),
    });
  }
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await cdp.detach();
}

async function expectNoAxeIssues(page: Page, name: string): Promise<void> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    violations.map((v) => `${v.id}: ${v.help}`),
    `axe on ${name}`,
  ).toEqual([]);
}

test("photos: swipe, open full screen, zoom in and go Back", async ({
  page,
}) => {
  const large = await drawPhotos(page);
  await page.goto(PRODUCT);
  const strip = page.getByRole("group", { name: "Product photos" });
  const photo = (n: number) =>
    strip.getByRole("button", { name: `Enlarge photo ${n} of 5` });
  await expect(photo(1)).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(large.size, "photos downloaded before any swipe").toBe(1);

  // --- Swipe on the page ---------------------------------------------------------------------
  const frame = (await strip.boundingBox())!; // visible, so it has a box
  const middle = frame.y + frame.height / 2;
  await swipe(
    page,
    { x: frame.x + frame.width * 0.8, y: middle },
    -frame.width * 0.6,
  );
  await expect(photo(2)).toHaveAttribute("tabindex", "0");
  await expect(photo(2)).toBeInViewport({ ratio: 0.9 });
  await expectNoAxeIssues(page, "product photos");

  // --- Full screen, zoom, and dragging the zoomed photo --------------------------------------
  await photo(2).tap();
  const viewer = page.getByRole("dialog", { name: "Product photos" });
  const position = viewer.getByRole("status");
  await expect(position).toHaveText("Photo 2 of 5");
  await expectNoAxeIssues(page, "photo viewer");

  const screen = page.viewportSize()!; // set by the project's device
  await page.touchscreen.tap(screen.width / 2, screen.height / 2);
  const zoomed = viewer.getByRole("button", { name: "Zoom out" });
  await expect(zoomed).toBeVisible();
  expect((await zoomed.boundingBox())!.width).toBeGreaterThan(screen.width * 2);
  for (let i = 0; i < 4; i++) {
    await swipe(
      page,
      { x: screen.width * 0.9, y: screen.height / 2 },
      -screen.width * 0.8,
    );
  }
  await expect(position).toHaveText("Photo 2 of 5");
  await expect(zoomed).toBeVisible();

  // --- The next photo starts unzoomed; Back closes the viewer, not the page ------------------
  await viewer.getByRole("button", { name: "Next photo" }).tap();
  await expect(position).toHaveText("Photo 3 of 5");
  await expect(zoomed).toHaveCount(0);
  await page.goBack();
  await expect(viewer).toHaveCount(0);
  expect(new URL(page.url()).pathname).toBe(PRODUCT);
  await expect(photo(3)).toBeFocused();
  await expect(photo(3)).toBeInViewport({ ratio: 0.9 });
});

test.describe("on a computer", () => {
  test.use({
    viewport: { width: 1440, height: 900 },
    isMobile: false,
    hasTouch: false,
  });

  test("the photo scrolls with the page and the details stand below both columns", async ({
    page,
  }) => {
    await drawPhotos(page);
    await page.goto(PRODUCT);
    const box = async (target: Locator) => (await target.boundingBox())!; // visible, so it has one
    const photos = page.getByRole("group", { name: "Product photos" });
    const lastSmallPhoto = page.getByRole("button", {
      name: "Photo 5",
      exact: true,
    });
    const buyNow = page.getByRole("button", { name: "Buy now" });
    const about = page.getByRole("region", { name: "About this item" });
    await expect(lastSmallPhoto).toBeVisible();
    await expect(buyNow).toBeVisible();

    // Beside the photos, the details would leave an empty column under them.
    const details = await box(about);
    const photosStart = await box(photos);
    expect(details.x).toBeCloseTo(photosStart.x, 0);
    for (const side of [lastSmallPhoto, buyNow]) {
      const { y, height } = await box(side);
      expect(details.y).toBeGreaterThan(y + height);
    }

    await page.evaluate(() => window.scrollTo(0, 300));
    await expect
      .poll(async () => Math.round((await box(photos)).y))
      .toBe(Math.round(photosStart.y - 300));
  });
});
