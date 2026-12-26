import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
export const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD ?? "cartmandu-demo";

/** The API's log: a file in CI (E2E_API_LOG), the compose logs locally. */
function apiLog(): string {
  const file = process.env.E2E_API_LOG;
  if (file) return readFileSync(file, "utf8");
  const command = process.env.E2E_LOG_COMMAND ?? "podman compose logs api";
  return execSync(`${command} 2>&1`, {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
}

/**
 * Shoes and clothes ask for a size before they go into the cart: picks the first one in stock.
 * Returns how the size reads on orders, so a test can look for it there.
 */
export async function chooseSize(page: Page): Promise<RegExp> {
  const key = page
    .getByRole("group", { name: /^Size/ })
    .locator("label:has(input:enabled)")
    .first();
  const size = (await key.innerText()).trim();
  await key.click();
  return new RegExp(`Size: (EU )?${size}\\b`);
}

/**
 * The delivery code the buyer would get by SMS. In development the API writes it to its log
 * (`make otp`); nothing else exposes it, so the test reads the log like a person would.
 */
export async function deliveryCode(orderNumber: string): Promise<string> {
  const pattern = new RegExp(
    `delivery code for order ${orderNumber} to \\S+: (\\d{6})`,
    "g",
  );
  let code: string | undefined;
  await expect
    .poll(
      () => {
        const matches = [...apiLog().matchAll(pattern)];
        code = matches.at(-1)?.[1];
        return code;
      },
      {
        message: `delivery code for ${orderNumber} in the API log`,
        timeout: 15_000,
      },
    )
    .toMatch(/^\d{6}$/);
  return code!;
}

/** Demo seller account for a business name, from the seeded catalogue (`<ref>.seller@...`). */
export function sellerEmail(businessName: string): string {
  const sellers = JSON.parse(
    readFileSync(resolve(ROOT, "data/catalogue/sellers.json"), "utf8"),
  ) as { seller_id: string; name: string }[];
  const seller = sellers.find((s) => s.name === businessName);
  if (!seller) throw new Error(`no demo seller named ${businessName}`);
  return `${seller.seller_id.toLowerCase()}.seller@example.com`;
}

export async function signIn(page: Page, email: string): Promise<void> {
  await page.goto("/login");
  await page.getByRole("radio", { name: "Email" }).click();
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(DEMO_PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

/** axe against WCAG 2.1 A and AA: serious and critical issues fail, others are only printed. */
export async function checkAccessibility(
  page: Page,
  name: string,
): Promise<void> {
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
