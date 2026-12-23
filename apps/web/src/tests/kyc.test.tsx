import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { json, mockApi } from "./mockApi";
import { renderApp } from "./renderApp";

/** Seller PAN/VAT documents for verification (Nepal roadmap N12). */

afterEach(() => {
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

const seller = (status: string) => ({
  id: "s1",
  email: "sa@example.com",
  full_name: "Sita Seller",
  role: "seller",
  is_guest: false,
  seller_profile: { business_name: "Patan Mart", verification_status: status },
});
const ON_FILE = {
  content_type: "application/pdf",
  uploaded_at: "2026-12-11T05:00:00Z",
  delete_after: null,
};

function asSeller(status: string, extra: Parameters<typeof mockApi>[0] = {}) {
  document.cookie = "tcn_csrf=csrf-token-123; path=/";
  return mockApi({
    "GET /api/v1/auth/me": () => json(seller(status)),
    "GET /api/v1/seller/dashboard": () => json({ restock_alerts: 0 }),
    "GET /api/v1/seller/sales": () => json([]),
    ...extra,
  });
}

describe("seller verification document", () => {
  it("uploads a PDF of the certificate while verification is pending", async () => {
    let onFile: typeof ON_FILE | null = null;
    const { requests } = asSeller("pending", {
      "GET /api/v1/seller/kyc-document": () => json(onFile),
      "POST /api/v1/seller/kyc-document": () => {
        onFile = ON_FILE;
        return json(ON_FILE, 201);
      },
    });
    const user = userEvent.setup();
    renderApp("/seller/sales");

    const card = await screen.findByRole("region", { name: "PAN or VAT certificate" });
    expect(await within(card).findByText("Not uploaded yet.")).toBeVisible();
    const file = new File(["%PDF-1.4 test"], "pan.pdf", { type: "application/pdf" });
    await user.upload(
      within(card).getByLabelText("Certificate file (a JPG or PNG photo, or a PDF up to 5 MB)"),
      file,
    );
    await user.click(within(card).getByRole("button", { name: "Upload certificate" }));

    await waitFor(() => expect(requests.some((r) => r.method === "POST")).toBe(true));
    const post = requests.find((r) => r.method === "POST")!;
    expect(post.headers.get("Content-Type")).toBe("application/pdf");
    expect(await within(card).findByText(/On file: PDF, uploaded/)).toBeVisible();
  });

  it("refuses other kinds of file before sending them", async () => {
    const { requests } = asSeller("pending", {
      "GET /api/v1/seller/kyc-document": () => json(null),
    });
    const user = userEvent.setup({ applyAccept: false });
    renderApp("/seller/sales");

    const card = await screen.findByRole("region", { name: "PAN or VAT certificate" });
    const gif = new File(["GIF89a"], "pan.gif", { type: "image/gif" });
    await user.upload(
      within(card).getByLabelText("Certificate file (a JPG or PNG photo, or a PDF up to 5 MB)"),
      gif,
    );
    await user.click(within(card).getByRole("button", { name: "Upload certificate" }));

    expect(within(card).getByText("Choose a JPG or PNG photo, or a PDF.")).toBeVisible();
    expect(requests.some((r) => r.method === "POST")).toBe(false);
  });

  it("is not asked of a verified seller", async () => {
    asSeller("verified");
    renderApp("/seller/sales");

    await screen.findByRole("navigation", { name: "Seller panel" });
    expect(screen.queryByRole("region", { name: "PAN or VAT certificate" })).toBeNull();
  });
});

const ADMIN = {
  id: "a1",
  email: "admin@example.com",
  full_name: "Asha Admin",
  role: "admin",
  is_guest: false,
  seller_profile: null,
};
const applicant = (id: string, name: string, kyc: typeof ON_FILE | null) => ({
  user_id: id,
  business_name: name,
  pan_vat_number: "600000901",
  ships_from_district: "Kaski",
  full_name: "Demo Applicant",
  email: `${id}@example.com`,
  phone: null,
  status: "pending",
  registered_at: "2026-12-08T04:00:00Z",
  status_changed_at: "2026-12-08T04:00:00Z",
  listings: 0,
  listings_shown: 0,
  kyc_document: kyc,
});

describe("admin verification screen", () => {
  it("links to the certificate when there is one", async () => {
    document.cookie = "tcn_csrf=csrf-token-123; path=/";
    mockApi({
      "GET /api/v1/auth/me": () => json(ADMIN),
      "GET /api/v1/admin/overview": () =>
        json({ pending_sellers: 2, disputes: 0, flagged_orders: 0, held_reviews: 0 }),
      "GET /api/v1/admin/sellers": () =>
        json({
          items: [
            applicant("u1", "Pokhara Lokta Crafts", ON_FILE),
            applicant("u2", "Bhaktapur Pottery", null),
          ],
          total: 2,
          counts: { pending: 2, verified: 0, rejected: 0 },
          next_offset: null,
        }),
    });
    renderApp("/admin/sellers");

    await userEvent.click(await screen.findByRole("button", { name: /^Pokhara Lokta Crafts/ }));
    const link = await screen.findByRole("link", {
      name: "Open the PAN/VAT certificate of Pokhara Lokta Crafts (PDF)",
    });
    expect(link).toHaveAttribute("href", "/api/v1/admin/sellers/u1/kyc-document");
    expect(link).toHaveAttribute("target", "_blank");
    expect(screen.getByText("No certificate yet")).toBeVisible();
  });
});
