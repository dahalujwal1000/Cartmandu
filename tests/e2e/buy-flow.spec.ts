import {
  expect,
  test,
  type Browser,
  type Locator,
  type Page,
} from "@playwright/test";

import { chooseSize, deliveryCode, sellerEmail, signIn } from "./support";

/**
 * The release gate (AGENTS.md 11): a guest finds shoes by their Nepali name, picks a size, checks
 * out with cash on delivery, the seller ships, the rider confirms delivery with the buyer's code and
 * escrow releases the money. Three people, three separate browsers, one real stack.
 */

async function newPerson(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ ...test.info().project.use });
  return context.newPage();
}

test("guest buys with cash on delivery; seller ships; rider delivers with the code", async ({
  browser,
}) => {
  // --- Buyer: search in Romanized Nepali, open a product, add it to the cart -----------------
  const buyer = await newPerson(browser);
  await buyer.goto("/");
  await buyer.getByRole("button", { name: "Search Cartmandu" }).click();
  const search = buyer.getByRole("combobox", { name: "Search products" });
  await search.fill("juta");
  await search.press("Enter");
  await expect(buyer).toHaveURL(/\/products\?.*q=juta/);
  const results = buyer.locator('main a[href^="/products/"]');
  await expect(results.first()).toBeVisible();
  await results.first().click();

  await buyer.getByRole("button", { name: "Add to cart" }).first().click();
  await expect(buyer.getByText("Choose a size first")).toBeVisible();
  const size = await chooseSize(buyer);
  await buyer.getByRole("button", { name: "Add to cart" }).first().click();
  await expect(buyer.getByText("Added to your cart.")).toBeVisible();

  // --- Buyer: guest checkout to a Kathmandu landmark address, cash on delivery ---------------
  await buyer.goto("/checkout");
  await buyer.getByLabel("Recipient's name").fill("E2E Guest Buyer");
  await buyer.getByLabel("Mobile number").fill("9800000042");
  const province = buyer.getByLabel("Province");
  await expect(province.locator("option", { hasText: "Bagmati" })).toHaveCount(
    1,
  );
  await province.selectOption("Bagmati");
  await buyer.getByLabel("District").selectOption("Kathmandu");
  await buyer
    .getByLabel("Municipality / Rural municipality")
    .fill("Kathmandu Metropolitan City");
  await buyer.getByLabel("Ward no.").fill("10");
  await buyer.getByRole("button", { name: "Continue" }).click();

  const review = buyer.getByRole("region", { name: "2. Review your order" });
  await expect(review).toBeVisible();
  // Chrome on Android draws any outline of a radio button as a square around the circle.
  await expect(
    review.getByRole("radio", { name: "Collect from a pickup point" }),
  ).toHaveCSS("outline-style", "none");
  await review.getByRole("radio", { name: /Cash on delivery/ }).check();
  await review.getByRole("button", { name: "Place order" }).click();
  await expect(
    buyer.getByText(/Thank you! Order CM-\d+ is placed\./),
  ).toBeVisible();

  const orderLink = buyer
    .getByRole("link", { name: /^Order CM-\d+-\d+$/ })
    .first();
  const orderNumber = (await orderLink.innerText())
    .replace("Order ", "")
    .trim();
  const card = buyer.locator("li", { has: orderLink });
  const sellerName = (await card.getByText(/· From /).innerText())
    .split("· From ")[1]!
    .trim();
  await orderLink.click();
  await expect(
    buyer.getByText("Confirmed · pay on delivery").first(),
  ).toBeVisible();
  await expect(buyer.getByText(size).first()).toBeVisible();
  const orderUrl = buyer.url();

  // --- Seller: hand the parcel to a rider ----------------------------------------------------
  const seller = await newPerson(browser);
  await signIn(seller, sellerEmail(sellerName));
  await seller.goto("/seller/orders");
  const sellerCard = seller.locator("li", { hasText: `Order ${orderNumber}` });
  await expect(sellerCard.getByText(size).first()).toBeVisible();
  await sellerCard
    .getByRole("button", { name: "Ship: hand to a rider" })
    .click();
  await expect(
    sellerCard.getByRole("button", { name: "Ship: hand to a rider" }),
  ).toHaveCount(0);

  // --- Rider: whoever was assigned (the least busy of the two demo riders) -------------------
  const rider = await newPerson(browser);
  let task: Locator | null = null;
  for (const email of ["rider1@example.com", "rider2@example.com"]) {
    await rider.context().clearCookies();
    await signIn(rider, email);
    await rider.goto("/rider");
    await expect(
      rider.getByRole("heading", { name: "My deliveries" }),
    ).toBeVisible();
    const item = rider.locator("li", { hasText: `Order ${orderNumber}` });
    const others = rider.locator("li", { hasText: /Order CM-/ });
    await expect(
      item
        .or(others.first())
        .or(rider.getByText("No deliveries assigned right now.")),
    ).toBeVisible();
    if ((await item.count()) > 0) {
      task = item.getByRole("link").first();
      break;
    }
  }
  expect(task, `a demo rider was assigned order ${orderNumber}`).not.toBeNull();
  await task!.click();

  await expect(rider.getByText(size).first()).toBeVisible();
  await rider.getByRole("button", { name: "I have arrived" }).click();
  const code = await deliveryCode(orderNumber);
  await rider.getByLabel("Buyer's 6-digit code").fill(code);
  await rider
    .getByRole("checkbox", { name: /I collected Rs\. [\d,.]+ in cash/ })
    .check();
  await rider.getByRole("button", { name: "Confirm delivery" }).click();
  await expect(rider.getByText("Delivered. Thank you!")).toBeVisible();

  // --- Buyer: delivered, and the seller's money is out of escrow -----------------------------
  await buyer.goto(orderUrl);
  await expect(
    buyer.getByText(
      "Delivery confirmed with your code. The seller's payment is released.",
    ),
  ).toBeVisible();
});
