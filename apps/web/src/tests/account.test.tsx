import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { json, mockApi, problem } from "./mockApi";
import { renderApp } from "./renderApp";

const BUYER = {
  id: "00000000-0000-4000-8000-000000000001",
  email: "sita@example.com",
  full_name: "Sita Buyer",
  phone: null,
  role: "buyer",
  is_guest: false,
  seller_profile: null,
};

const SETTINGS = {
  items: [
    { kind: "order_shipped", outside_app: true },
    { kind: "order_delivered", outside_app: true },
  ],
};

function signedIn(extra: Parameters<typeof mockApi>[0] = {}) {
  document.cookie = "tcn_csrf=csrf-token-123; path=/";
  return mockApi({
    "GET /api/v1/auth/me": () => json(BUYER),
    "GET /api/v1/addresses": () => json([]),
    "GET /api/v1/auth/me/notifications": () => json(SETTINGS),
    ...extra,
  });
}

afterEach(() => {
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

describe("account settings", () => {
  it("changes the name and contact number", async () => {
    const { requests } = signedIn({
      "PATCH /api/v1/auth/me": () =>
        json({ ...BUYER, full_name: "Sita Thapa", phone: "9812345678" }),
    });
    const user = userEvent.setup();

    renderApp("/account");
    const profile = await screen.findByRole("region", { name: "Profile" });
    const name = within(profile).getByLabelText("Full name");
    await user.clear(name);
    await user.type(name, "Sita Thapa");
    await user.type(within(profile).getByLabelText("Contact number"), "123");
    await user.click(within(profile).getByRole("button", { name: "Save" }));
    expect(
      within(profile).getByText("Enter a 10-digit mobile number starting with 9."),
    ).toBeVisible();

    const phone = within(profile).getByLabelText("Contact number");
    await user.clear(phone);
    await user.type(phone, "9812345678");
    await user.click(within(profile).getByRole("button", { name: "Save" }));
    expect(await within(profile).findByText("Saved.")).toBeVisible();
    const sent = requests.find((r) => r.method === "PATCH")!;
    expect(await sent.json()).toEqual({
      full_name: "Sita Thapa",
      phone: "9812345678",
      clear_phone: false,
    });
  });

  it("explains a wrong current password", async () => {
    signedIn({
      "POST /api/v1/auth/password/change": () => problem(400, "wrong_password"),
    });
    const user = userEvent.setup();

    renderApp("/account");
    const box = await screen.findByRole("region", { name: "Password" });
    await user.type(within(box).getByLabelText("Current password"), "not-it");
    await user.type(within(box).getByLabelText("New password"), "lokta-paper-kettle-77");
    await user.click(within(box).getByRole("button", { name: "Change password" }));
    expect(await within(box).findByText("That is not your current password.")).toBeVisible();
  });

  it("keeps a message in the app only", async () => {
    const { requests } = signedIn({
      "PUT /api/v1/auth/me/notifications": () =>
        json({ items: [{ kind: "order_shipped", outside_app: false }, SETTINGS.items[1]] }),
    });
    const user = userEvent.setup();

    renderApp("/account");
    const box = await screen.findByRole("region", { name: "Notifications" });
    await user.click(await within(box).findByRole("checkbox", { name: "Order on its way" }));
    await waitFor(() =>
      expect(within(box).getByRole("checkbox", { name: "Order on its way" })).not.toBeChecked(),
    );
    const sent = requests.find((r) => r.method === "PUT")!;
    expect(await sent.json()).toEqual({ items: [{ kind: "order_shipped", outside_app: false }] });
  });

  it("turns order updates by SMS off (N7)", async () => {
    const { requests } = signedIn({
      "GET /api/v1/auth/me/notifications": () =>
        json({ ...SETTINGS, sms_updates: true, has_phone: true }),
      "PUT /api/v1/auth/me/notifications": () =>
        json({ ...SETTINGS, sms_updates: false, has_phone: true }),
    });
    const user = userEvent.setup();

    renderApp("/account");
    const box = await screen.findByRole("region", { name: "Notifications" });
    const sms = await within(box).findByRole("checkbox", {
      name: "Also text order updates to my phone",
    });
    expect(sms).toBeChecked();
    expect(within(box).getByText(/Placed, shipped, delivered and refunded/)).toBeVisible();

    await user.click(sms);

    await waitFor(() => expect(sms).not.toBeChecked());
    const sent = requests.find((r) => r.method === "PUT")!;
    expect(await sent.json()).toEqual({ items: [], sms_updates: false });
  });

  it("asks for a phone number before offering SMS updates (N7)", async () => {
    signedIn({
      "GET /api/v1/auth/me/notifications": () =>
        json({ ...SETTINGS, sms_updates: true, has_phone: false }),
    });

    renderApp("/account");
    const box = await screen.findByRole("region", { name: "Notifications" });
    const sms = await within(box).findByRole("checkbox", {
      name: "Also text order updates to my phone",
    });
    expect(sms).toBeDisabled();
    expect(sms).not.toBeChecked();
    expect(within(box).getByText("Add a contact number above to get texts.")).toBeVisible();
  });

  it("shows the newest order still in progress on the My orders row", async () => {
    const order = (number: string, status: string) => ({
      id: `11111111-1111-4111-8111-11111111111${number.slice(-1)}`,
      number,
      checkout_id: "22222222-2222-4222-8222-222222222222",
      placed_at: "2026-12-10T08:00:00Z",
      status,
      payment_method: "esewa",
      seller_id: "33333333-3333-4333-8333-333333333333",
      seller_name: "Kathmandu Gadget Hub",
      item_count: 1,
      total_paisa: 349_900,
      first_item: null,
    });
    signedIn({
      "GET /api/v1/orders": () =>
        json({
          items: [order("CM-001007-1", "COMPLETED"), order("CM-001006-2", "SHIPPED")],
          next_cursor: null,
        }),
    });

    renderApp("/account");
    // The footer has a "My orders" link too: find the account page's row by its order.
    const latest = await screen.findByText("In progress: CM-001006-2");
    const row = latest.closest("a")!;
    expect(row).toHaveAttribute("href", "/orders");
    expect(row).toHaveAccessibleName(/^My orders/);
    expect(within(row).getByText("On the way")).toBeVisible();
    expect(screen.queryByText(/CM-001007-1/)).toBeNull();
  });

  it("deletes the account only after DELETE is typed", async () => {
    const { requests } = signedIn({
      "POST /api/v1/auth/me/delete": () => new Response(null, { status: 204 }),
    });
    const user = userEvent.setup();

    renderApp("/account");
    const privacy = await screen.findByRole("region", { name: "Privacy" });
    await user.click(within(privacy).getByRole("button", { name: "Delete my account…" }));
    const confirm = within(privacy).getByRole("button", { name: "Delete my account for good" });
    expect(confirm).toBeDisabled();
    await user.type(within(privacy).getByLabelText("Password"), "correct-horse-battery");
    await user.type(within(privacy).getByLabelText("Type DELETE to confirm"), "DELETE");
    await user.click(confirm);

    await waitFor(() => expect(requests.some((r) => r.url.endsWith("/auth/me/delete"))).toBe(true));
    const sent = requests.find((r) => r.url.endsWith("/auth/me/delete"))!;
    expect(await sent.json()).toEqual({ password: "correct-horse-battery", confirm: "DELETE" });
  });

  it("says why an account with orders in progress cannot be deleted", async () => {
    signedIn({ "POST /api/v1/auth/me/delete": () => problem(409, "orders_in_progress") });
    const user = userEvent.setup();

    renderApp("/account");
    const privacy = await screen.findByRole("region", { name: "Privacy" });
    await user.click(within(privacy).getByRole("button", { name: "Delete my account…" }));
    await user.type(within(privacy).getByLabelText("Type DELETE to confirm"), "DELETE");
    await user.click(within(privacy).getByRole("button", { name: "Delete my account for good" }));
    expect(await within(privacy).findByText(/You have orders in progress/)).toBeVisible();
  });

  it("offers staff no way to delete themselves", async () => {
    signedIn({ "GET /api/v1/auth/me": () => json({ ...BUYER, role: "rider" }) });

    renderApp("/account");
    const privacy = await screen.findByRole("region", { name: "Privacy" });
    expect(within(privacy).getByRole("button", { name: "Download my data" })).toBeVisible();
    expect(within(privacy).queryByRole("button", { name: /Delete my account/ })).toBeNull();
    expect(screen.queryByRole("region", { name: "Notifications" })).toBeNull();
  });
});
