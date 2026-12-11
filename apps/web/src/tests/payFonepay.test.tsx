import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { json, mockApi } from "./mockApi";
import { renderApp } from "./renderApp";

/** Fonepay QR and ConnectIPS mock gateways (Nepal roadmap N5). */

const BACK = () => encodeURIComponent(`${window.location.origin}/checkout/payment/p1`);
const RESULT = {
  payment_id: "p1",
  checkout_id: "c1",
  checkout_number: "CM-001001",
  method: "fonepay",
  status: "completed",
  failure_reason: null,
};

describe("Fonepay mock page", () => {
  it("shows the payment's QR code and returns paid after \"I've paid\"", async () => {
    const { requests } = mockApi({
      "GET /api/v1/orders": () => json({ items: [], next_cursor: null }),
      "POST /api/v1/payments/p1/confirm": () => json(RESULT),
    });
    const user = userEvent.setup();

    renderApp(`/pay/mock?payment=p1&amount=250000&method=fonepay&return=${BACK()}`);

    expect(await screen.findByRole("heading", { name: "Test payment: Fonepay QR" })).toBeVisible();
    const qr = screen.getByRole("img", { name: "QR code to pay Rs. 2,500 with Fonepay QR" });
    expect(qr).toHaveAttribute("src", "/api/v1/payments/p1/qr");
    expect(screen.getByText(/Scan with any Nepali banking or wallet app/)).toBeVisible();

    await user.click(screen.getByRole("button", { name: "I've paid" }));

    expect(await screen.findByText("Thank you! Order CM-001001 is placed.")).toBeInTheDocument();
    const body = (await requests.find((r) => r.url.endsWith("/confirm"))!.json()) as {
      params: Record<string, string>;
    };
    expect(body.params.status).toBe("success");
  });

  it("never builds a QR address from a payment id that is not an id", async () => {
    mockApi();
    renderApp(`/pay/mock?payment=..%2F..%2Fadmin&amount=250000&method=fonepay&return=${BACK()}`);

    expect(await screen.findByText("This payment link is not valid.")).toBeInTheDocument();
    expect(screen.queryByRole("img")).toBeNull();
  });
});

describe("ConnectIPS mock page", () => {
  it("is a plain test payment with no QR code", async () => {
    mockApi();
    renderApp(`/pay/mock?payment=p1&amount=250000&method=connectips&return=${BACK()}`);

    expect(await screen.findByRole("heading", { name: "Test payment: connectIPS" })).toBeVisible();
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByRole("button", { name: "Pay (test)" })).toBeEnabled();
  });
});
