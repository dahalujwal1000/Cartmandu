import { chooseSize, signIn } from "./support";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/**
 * Accessibility (M13, ADR 0031): axe checks the pages every buyer passes through against
 * WCAG 2.1 A and AA. A serious or critical issue fails the run; minor and moderate ones are
 * listed in the test output so they can be fixed without blocking a release.
 */

async function check(page: Page, name: string): Promise<void> {
  await page.waitForLoadState("networkidle");
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  const lines = results.violations.map(
    (v) =>
      `${v.impact ?? "?"}: ${v.id} (${v.nodes.length}) ${v.help}\n    ${v.nodes
        .slice(0, 3)
        .map((n) => n.target.join(" "))
        .join("\n    ")}`,
  );
  if (lines.length) console.log(`axe on ${name}:\n  ${lines.join("\n  ")}`);
  const blocking = results.violations.filter(
    (v) =>
      v.impact === "serious" ||
      v.impact === "critical" ||
      v.id === "label-content-name-mismatch",
  );
  expect(
    blocking.map((v) => `${v.id}: ${v.help}`),
    `axe on ${name}`,
  ).toEqual([]);
}

test("home, product, cart, checkout and sign-in pass axe", async ({ page }) => {
  await page.goto("/");
  const openSearch = page.getByRole("button", { name: "Search Cartmandu" });
  await expect(openSearch).toBeVisible();
  await check(page, "home");
  await openSearch.click();
  const search = page.getByRole("combobox", { name: "Search products" });
  await expect(search).toBeVisible();
  await expect(search).toBeFocused();
  await check(page, "mobile search");
  await search.press("Escape");
  await expect(openSearch).toBeFocused();

  await page.goto("/products?q=juta");
  const first = page.locator('main a[href^="/products/"]').first();
  await expect(first).toBeVisible();
  await first.click();
  await expect(
    page.getByRole("button", { name: "Add to cart" }).first(),
  ).toBeVisible();
  await check(page, "product");
  await page.getByRole("button", { name: "Size guide" }).click();
  const guide = page.getByRole("dialog", { name: "Size guide" });
  await expect(guide).toBeVisible();
  // It fades in, and axe would measure the pale words halfway.
  await guide.evaluate((dialog) =>
    Promise.all(dialog.getAnimations({ subtree: true }).map((a) => a.finished)),
  );
  await check(page, "size guide");
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog")).toHaveCount(0); // it fades out, and axe would see that

  await page.getByRole("button", { name: "Add to cart" }).first().click();
  await expect(page.getByText("Choose a size first")).toBeVisible();
  await check(page, "product, asking for a size");
  await chooseSize(page);
  await page.getByRole("button", { name: "Add to cart" }).first().click();
  await expect(page.getByText("Added to your cart.")).toBeVisible();
  await page.goto("/cart");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await check(page, "cart");

  await page.goto("/checkout");
  await expect(page.getByLabel("Recipient's name")).toBeVisible();
  await check(page, "checkout");

  await page.goto("/login");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await check(page, "sign-in");
});

test("registration and seller details pass axe", async ({ page }) => {
  await page.goto("/register");
  await expect(page.getByLabel("Full name")).toBeVisible();
  await check(page, "registration");
  await page.getByRole("radio", { name: "Seller" }).check();
  await page.getByLabel("Full name").fill("Maya Gurung");
  await page.getByLabel("Email", { exact: true }).fill("maya@example.com");
  await page.getByLabel("Password", { exact: true }).fill("sample-passphrase");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByLabel("Business name")).toBeVisible();
  await check(page, "seller details");
});

test("a festival's gifts can be filtered and pass axe", async ({ page }) => {
  await page.goto("/gifts/dashain");
  await expect(
    page.getByRole("heading", { level: 1, name: "Dashain gifts" }),
  ).toBeVisible();
  const all = await page.getByText(/^\d+ gifts$/).innerText();
  await page.getByRole("button", { name: "Kids" }).click();
  await expect(page).toHaveURL(/\?for=kids$/);
  await expect(page.getByText(all, { exact: true })).toHaveCount(0);
  await expect(page.getByRole("list", { name: "Gifts" })).toBeVisible();
  await check(page, "festival gifts");
});

test("finding an order and complaining without an account pass axe", async ({
  page,
}) => {
  await page.goto("/track");
  await expect(page.getByLabel("Order number")).toBeVisible();
  await check(page, "find your order");

  await page.goto("/complaints");
  await page.getByRole("button", { name: "Send complaint" }).click();
  await expect(page.getByText("Choose what it is about.")).toBeVisible();
  await check(page, "complaints, with missing answers");
  await page.getByLabel("What is it about?").selectOption("delivery");
  await page
    .getByLabel("What happened?")
    .fill("The rider asked for more money than the order says.");
  await page
    .getByLabel("Your mobile number or email")
    .first()
    .fill("9812345678");
  await page.getByRole("button", { name: "Send complaint" }).click();
  await expect(page.getByRole("status")).toContainText("has arrived");
  await check(page, "a complaint that arrived");
});

for (const [account, paths] of [
  ["buyer", ["/", "/account", "/orders", "/complaints"]],
  ["s001.seller", ["/seller", "/seller/products", "/seller/analytics"]],
  ["admin", ["/admin", "/admin/users", "/admin/sellers", "/admin/complaints"]],
  ["rider1", ["/rider"]],
] as const) {
  test(`authenticated accessibility for ${account}`, async ({ page }) => {
    await signIn(page, account + "@example.com");
    for (const path of paths) {
      await page.goto(path);
      await expect(page.locator("main h1").first()).toBeAttached();
      expect(new URL(page.url()).pathname).toBe(path);
      await check(page, path);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    }
  });
}
