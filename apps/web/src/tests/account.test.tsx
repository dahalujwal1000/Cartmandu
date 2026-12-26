import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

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
    const profile = await screen.findByRole("region", { name: "Personal details" });
    const name = within(profile).getByLabelText("Full name");
    await user.clear(name);
    await user.type(name, "Sita Thapa");
    await user.type(within(profile).getByLabelText("Mobile number"), "123");
    await user.click(within(profile).getByRole("button", { name: "Save changes" }));
    expect(
      within(profile).getByText("Enter a 10-digit mobile number starting with 9."),
    ).toBeVisible();

    const phone = within(profile).getByLabelText("Mobile number");
    await user.clear(phone);
    await user.type(phone, "9812345678");
    await user.click(within(profile).getByRole("button", { name: "Save changes" }));
    expect(await within(profile).findByText("Saved.")).toBeVisible();
    const sent = requests.find((r) => r.method === "PATCH")!;
    expect(await sent.json()).toEqual({
      full_name: "Sita Thapa",
      phone: "9812345678",
      clear_phone: false,
    });
  });

  it("shows the saved email and discards unsaved profile edits on Cancel", async () => {
    const { requests } = signedIn();
    const user = userEvent.setup();
    renderApp("/account");
    const profile = within(await screen.findByRole("region", { name: "Personal details" }));
    expect(profile.getByLabelText("Email")).toHaveAttribute("readonly");
    expect(profile.getByLabelText("Email")).toHaveValue(BUYER.email);
    expect(profile.getByText("+977")).toBeVisible();
    await user.type(profile.getByLabelText("Full name"), " Jr");
    await user.type(profile.getByLabelText("Mobile number"), "12");
    await user.click(profile.getByRole("button", { name: "Cancel" }));
    expect(profile.getByLabelText("Full name")).toHaveValue(BUYER.full_name);
    expect(profile.getByLabelText("Mobile number")).toHaveValue("");
    expect(requests.some((r) => r.method === "PATCH")).toBe(false);
  });

  it("refreshes SMS availability on phone changes and never shows Saved on a bad edit", async () => {
    let hasPhone = false;
    signedIn({
      "GET /api/v1/auth/me/notifications": () =>
        json({ ...SETTINGS, has_phone: hasPhone, sms_updates: true }),
      "PATCH /api/v1/auth/me": async (request) => {
        const { phone } = await request.json();
        hasPhone = !!phone;
        return json({ ...BUYER, phone });
      },
    });
    const user = userEvent.setup();
    renderApp("/account");
    const profile = await screen.findByRole("region", { name: "Personal details" });
    const phone = within(profile).getByLabelText("Mobile number");
    const save = within(profile).getByRole("button", { name: "Save changes" });
    await user.click(await screen.findByRole("button", { name: "Notifications" }));
    const sms = await screen.findByRole("checkbox", {
      name: "Text me order updates",
    });
    expect(sms).toBeDisabled();
    expect(
      screen.getByRole("link", { name: "Add a contact number to get texts." }),
    ).toHaveAttribute("href", `#${phone.id}`);
    await user.type(phone, "9800000042");
    await user.click(save);
    expect(await within(profile).findByText("Saved.")).toBeVisible();
    expect(sms).toBeEnabled();
    expect(sms).toBeChecked();
    await user.clear(phone);
    expect(within(profile).queryByText("Saved.")).toBeNull();
    await user.type(phone, "123");
    await user.click(save);
    expect(phone).toHaveAttribute("aria-invalid", "true");
    expect(within(profile).queryByText("Saved.")).toBeNull();
    await user.clear(phone);
    await user.click(save);
    await waitFor(() => expect(sms).toBeDisabled());
    expect(sms).not.toBeChecked();
  });

  it("links the buyer to shopping and groups settings by topic", async () => {
    signedIn({
      "GET /api/v1/auth/me/notifications": () =>
        json({
          items: [
            ...SETTINGS.items,
            { kind: "price_drop", outside_app: true },
            { kind: "return_rejected", outside_app: true },
          ],
        }),
    });
    renderApp("/account");
    const menu = within(await screen.findByRole("group", { name: "Shopping shortcuts" }));
    for (const [label, url] of [
      ["My orders", "/orders"],
      ["Wishlist", "/wishlist"],
      ["Messages", "/messages"],
    ]) {
      expect(menu.getByRole("link", { name: label })).toHaveAttribute("href", url);
    }
    const main = within(screen.getByRole("main"));
    expect(main.getByRole("link", { name: "Saved addresses" })).toHaveAttribute(
      "href",
      "/account#addresses",
    );
    expect(document.querySelectorAll('main a[href="/account#addresses"]')).toHaveLength(1);
    expect(document.querySelectorAll('main a[href="/account#profile"]')).toHaveLength(1);
    expect(main.queryByText("Buyer")).not.toBeInTheDocument();
    expect(main.queryByRole("link", { name: "Edit profile" })).not.toBeInTheDocument();
    await userEvent.click(main.getByRole("link", { name: "Notifications" }));
    await userEvent.click(await screen.findByText("Choose individual alerts"));
    for (const label of ["Orders and payments", "Returns and disputes", "Products and questions"]) {
      expect(await screen.findByRole("group", { name: label })).toBeVisible();
    }
  });

  it("shows phone sign-in and the unread count next to Messages", async () => {
    signedIn({
      "GET /api/v1/auth/me": () =>
        json({ ...BUYER, full_name: "Sita Kumari Shrestha", email: null, phone: "9800000046" }),
      "GET /api/v1/chat/threads": () => json({ items: [], unread_total: 114 }),
    });
    renderApp("/account");
    expect(await screen.findByText("You sign in by phone")).toBeVisible();
    expect(screen.getByText("Sita Kumari Shrestha")).toBeVisible();
    const messages = await within(screen.getByRole("main")).findByRole("link", {
      name: "Messages, 114 unread",
    });
    expect(messages).toHaveAttribute("href", "/messages");
    expect(messages).toHaveTextContent("(114)");
  });

  it("selects Profile when scrolling back above all account sections", async () => {
    signedIn();
    renderApp("/account");
    const nav = within(await screen.findByRole("navigation", { name: "On this page" }));
    const sections = Array.from(document.querySelectorAll("main section[id]"));
    let scroll = 1500;
    sections.forEach((section, index) => {
      vi.spyOn(section, "getBoundingClientRect").mockImplementation(
        () => new DOMRect(0, 300 + index * 300 - scroll, 390, 280),
      );
    });
    fireEvent.scroll(window);
    expect(nav.getByRole("link", { name: "Privacy" })).toHaveAttribute("aria-current", "location");
    scroll = 0;
    fireEvent.scroll(window);
    expect(nav.getByRole("link", { name: "Profile" })).toHaveAttribute("aria-current", "location");
    expect(nav.getByRole("link", { name: "Privacy" })).not.toHaveAttribute("aria-current");
  });

  it("moves focus into compact product search and restores it on Escape", async () => {
    // Only phone headers have a search opener. Desktops have a persistent input.
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("width <"),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    try {
      signedIn();
      const user = userEvent.setup();
      renderApp("/account");
      const toggle = await screen.findByRole("button", { name: "Search Cartmandu" });
      await user.click(toggle);
      expect(toggle).toHaveAttribute("aria-expanded", "true");
      expect(screen.getByRole("combobox", { name: "Search products" })).toHaveFocus();
      await user.keyboard("{Escape}");
      expect(toggle).toHaveAttribute("aria-expanded", "false");
      expect(toggle).toHaveFocus();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("explains a wrong current password", async () => {
    signedIn({
      "POST /api/v1/auth/password/change": () => problem(400, "wrong_password"),
    });
    const user = userEvent.setup();

    renderApp("/account");
    await userEvent.click(await screen.findByRole("button", { name: "Password" }));
    const box = await screen.findByRole("region", { name: "Password" });
    await user.type(within(box).getByLabelText("Current password"), "not-it");
    await user.type(within(box).getByLabelText("New password"), "lokta-paper-kettle-77");
    await user.click(within(box).getByRole("button", { name: "Update password" }));
    expect(await within(box).findByText("That is not your current password.")).toBeVisible();
  });

  it("changes order alerts together without changing wishlist or return alerts", async () => {
    const items = [
      { kind: "order_shipped", outside_app: false },
      { kind: "order_delivered", outside_app: true },
      { kind: "price_drop", outside_app: true },
      { kind: "return_rejected", outside_app: true },
    ];
    const { requests } = signedIn({
      "GET /api/v1/auth/me/notifications": () => json({ items }),
      "PUT /api/v1/auth/me/notifications": () =>
        json({ items: items.map((i) => ({ ...i, outside_app: true })) }),
    });
    const user = userEvent.setup();
    renderApp("/account");
    await user.click(await screen.findByRole("button", { name: "Notifications" }));
    const updates = await screen.findByRole("checkbox", { name: "Order updates by email" });
    expect(updates).toBePartiallyChecked();
    await user.click(updates);
    await waitFor(() => expect(updates).toBeChecked());
    expect(await requests.find((r) => r.method === "PUT")!.json()).toEqual({
      items: [
        { kind: "order_shipped", outside_app: true },
        { kind: "order_delivered", outside_app: true },
      ],
    });
    expect(screen.getByRole("checkbox", { name: "Wishlist price drops" })).toBeChecked();
  });

  it("expands mobile settings and keeps the phone profile compact", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(width < 48rem)",
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    try {
      signedIn();
      const user = userEvent.setup();
      renderApp("/account");
      const toggle = await screen.findByRole("button", { name: "Password & security" });
      expect(toggle).toHaveAttribute("aria-expanded", "false");
      expect(screen.getByText(BUYER.email)).toBeVisible();
      expect(screen.queryByLabelText("Email")).toBeNull();
      expect(screen.getByRole("combobox", { name: /Language/ })).toBeVisible();
      await user.click(toggle);
      expect(screen.getByLabelText("Current password")).toBeVisible();
      await user.click(toggle);
      expect(toggle).toHaveAttribute("aria-expanded", "false");
      await user.click(screen.getByRole("button", { name: "Notifications" }));
      expect(screen.getByRole("link", { name: "View notifications" })).toHaveAttribute(
        "href",
        "/notifications",
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("keeps a message in the app only", async () => {
    const { requests } = signedIn({
      "PUT /api/v1/auth/me/notifications": () =>
        json({ items: [{ kind: "order_shipped", outside_app: false }, SETTINGS.items[1]] }),
    });
    const user = userEvent.setup();

    renderApp("/account");
    await userEvent.click(await screen.findByRole("button", { name: "Notifications" }));
    const box = await screen.findByRole("region", { name: "Notifications" });
    await user.click(await within(box).findByText("Choose individual alerts"));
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
    await userEvent.click(await screen.findByRole("button", { name: "Notifications" }));
    const box = await screen.findByRole("region", { name: "Notifications" });
    const sms = await within(box).findByRole("checkbox", {
      name: "Text me order updates",
    });
    expect(sms).toBeChecked();
    expect(
      within(box).getByText(/Get texts for orders, shipments, deliveries and refunds/),
    ).toBeVisible();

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
    await userEvent.click(await screen.findByRole("button", { name: "Notifications" }));
    const box = await screen.findByRole("region", { name: "Notifications" });
    const sms = await within(box).findByRole("checkbox", {
      name: "Text me order updates",
    });
    expect(sms).toBeDisabled();
    expect(sms).not.toBeChecked();
    expect(within(box).getByText("Add a contact number to get texts.")).toBeVisible();
  });

  it("links the newest active order straight to tracking", async () => {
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
    const row = await screen.findByRole("link", { name: /Order CM-001006-2.*Track order/ });
    expect(row).toHaveAttribute("href", "/orders/11111111-1111-4111-8111-111111111112");
    expect(screen.getByText("On the way")).toBeVisible();
    const steps = screen.getByRole("list", { name: "Order progress" });
    expect(within(steps).getByText("Shipped").closest("li")).toHaveAttribute(
      "aria-current",
      "step",
    );
    expect(screen.queryByText("Order CM-001007-1")).not.toBeInTheDocument();
    expect(document.querySelectorAll('main a[href="/orders"]')).toHaveLength(1);
    expect(screen.getByText("Rs. 3,499")).toBeVisible();
    expect(screen.queryByText(/CM-001007-1/)).toBeNull();
  });

  it("deletes the account only after DELETE is typed", async () => {
    const { requests } = signedIn({
      "POST /api/v1/auth/me/delete": () => new Response(null, { status: 204 }),
    });
    const user = userEvent.setup();

    renderApp("/account");
    await userEvent.click(await screen.findByRole("button", { name: "Privacy" }));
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
    await userEvent.click(await screen.findByRole("button", { name: "Privacy" }));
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
