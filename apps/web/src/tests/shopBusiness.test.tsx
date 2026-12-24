import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { json, mockApi } from "./mockApi";
import { renderApp } from "./renderApp";

const SHOP = {
  seller_id: "s1",
  slug: "patan-mart",
  name: "Patan Mart",
  verified: true,
  pan_vat_number: "600000901" as string | null,
  vat_registered: true,
  member_since: "2026-01-15T00:00:00Z",
  ships_from_district: "Lalitpur",
  rating_average: null,
  rating_count: 0,
  orders_completed: 0,
  record: null,
  record_from: 10,
};

function openShop(changes: Partial<typeof SHOP> = {}) {
  mockApi({
    "GET /api/v1/shops/patan-mart": () => json({ ...SHOP, ...changes }),
    "GET /api/v1/products": () => json({ items: [], next_cursor: null }),
  });
  renderApp("/shops/patan-mart");
  return screen.findByRole("region", { name: "Who is behind this shop" });
}

describe("who is behind a shop", () => {
  it("shows the registered name, the tax number and where it is", async () => {
    const box = await openShop();

    expect(box).toHaveTextContent("Business namePatan Mart");
    expect(box).toHaveTextContent("PAN/VAT number600000901 (sample)");
    expect(box).toHaveTextContent("VATRegistered, 13% is included in the prices");
    expect(box).toHaveTextContent("DistrictLalitpur");
    expect(box).toHaveTextContent("are on record and approved.");
  });

  it("says nothing about VAT when the shop never told us", async () => {
    expect(await openShop({ vat_registered: false })).not.toHaveTextContent("VATRegistered");
  });

  it("does not vouch for a shop that was not checked", async () => {
    const box = await openShop({ verified: false, pan_vat_number: null, vat_registered: false });

    expect(box).toHaveTextContent("Cartmandu has not checked this business yet.");
    expect(box).not.toHaveTextContent("PAN/VAT");
  });

  it("says how to reach the shop", async () => {
    const box = await openShop();

    expect(box).toHaveTextContent("ContactSend the shop a message here.");
    expect(within(box).getByRole("link", { name: "Complain to Cartmandu" })).toHaveAttribute(
      "href",
      "/complaints",
    );
  });
});
