import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { json, mockApi, problem } from "./mockApi";
import { renderApp } from "./renderApp";

const FOUND = {
  number: "CM-001001-1",
  placed_at: "2099-01-01T04:00:00Z",
  status: "SHIPPED",
  payment_method: "cod",
  seller_name: "Patan Mart",
  items: [
    {
      product_slug: "runner",
      name_en: "Road Runner",
      name_ne: null,
      image: null,
      variant_attributes: { size: "42" },
      quantity: 2,
    },
  ],
  earliest_date: "2099-01-03",
  latest_date: "2099-01-05",
  events: [
    { status: "PLACED", at: "2099-01-01T04:00:00Z" },
    { status: "COD_PENDING", at: "2099-01-01T04:00:01Z" },
    { status: "SHIPPED", at: "2099-01-02T04:00:00Z" },
  ],
};

function openPage(answer: (request: Request) => Response | Promise<Response>, path = "/track") {
  const api = mockApi({ "POST /api/v1/orders/lookup": answer });
  renderApp(path);
  return api;
}

async function search(number: string, phone: string) {
  await userEvent.type(await screen.findByLabelText("Order number"), number);
  await userEvent.type(screen.getByLabelText("Mobile number"), phone);
  await userEvent.click(screen.getByRole("button", { name: "Find my order" }));
}

describe("finding an order without an account", () => {
  it("shows where it is, what is in it and what has happened", async () => {
    const { requests } = openPage(() => json(FOUND));

    await search("CM-001001-1", "9800000002");

    const order = await screen.findByRole("region", { name: "Order CM-001001-1" });
    expect(order).toHaveTextContent("Patan Mart");
    expect(order).toHaveTextContent("Road Runner");
    expect(order).toHaveTextContent("Size: 42");
    expect(order).toHaveTextContent("× 2");
    expect(within(order).getByRole("heading", { name: "History" })).toBeVisible();
    const sent = requests.find((r) => r.method === "POST")!;
    expect(await sent.json()).toEqual({ number: "CM-001001-1", phone: "9800000002" });
  });

  it("says that the delivery code is on the other device", async () => {
    openPage(() => json({ ...FOUND, status: "DELIVERED_AWAITING_OTP" }));

    await search("CM-001001-1", "9800000002");

    expect(await screen.findByText(/The delivery code is not shown here/)).toBeVisible();
    expect(screen.getByText("Rider at your door", { selector: "span" })).toBeVisible();
  });

  it("says what to check when nothing is found, and where an account's orders are", async () => {
    openPage(() => problem(404, "order_not_found"));

    await search("CM-001001-1", "9811111111");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("No order has this number and mobile number.");
    expect(within(alert).getByRole("link", { name: "Sign in" })).toBeVisible();
  });

  it("asks people to wait after too many tries", async () => {
    openPage(() => problem(429, "rate_limited"));

    await search("CM-001001-1", "9811111111");

    expect(await screen.findByRole("alert")).toHaveTextContent(/wait|moment|minute/i);
  });

  it("asks for what is missing before it looks", async () => {
    const { requests } = openPage(() => json(FOUND));

    await userEvent.click(await screen.findByRole("button", { name: "Find my order" }));

    expect(screen.getByLabelText("Order number")).toHaveAccessibleDescription(
      "Enter the order number.",
    );
    expect(screen.getByLabelText("Mobile number")).toHaveAccessibleDescription(
      "Enter the mobile number.",
    );
    expect(requests.some((r) => r.method === "POST")).toBe(false);
  });

  it("catches half an order number before anybody is asked", async () => {
    const { requests } = openPage(() => json(FOUND));

    await search("CM-001001", "9800000002");

    const field = screen.getByLabelText("Order number");
    expect(field).toHaveAccessibleDescription(
      "The last part is missing. Write it like CM-001001-1.",
    );
    await userEvent.clear(field);
    await userEvent.type(field, "my shoes");
    await userEvent.click(screen.getByRole("button", { name: "Find my order" }));
    expect(field).toHaveAccessibleDescription("An order number looks like CM-001001-1.");
    // A slip must not use up the five tries.
    expect(requests.some((r) => r.method === "POST")).toBe(false);
  });

  it("is reachable for a guest without orders on this device", async () => {
    openPage(() => json(FOUND), "/orders");

    const link = await screen.findByRole("link", { name: "Find an order by its number" });
    expect(link).toHaveAttribute("href", "/track");
  });
});
