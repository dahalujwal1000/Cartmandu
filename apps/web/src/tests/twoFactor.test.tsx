import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { json, mockApi, problem } from "./mockApi";
import { renderApp } from "./renderApp";

const ADMIN = {
  id: "00000000-0000-4000-8000-000000000041",
  email: "admin@example.com",
  full_name: "Asha Admin",
  phone: null,
  role: "admin",
  is_guest: false,
  seller_profile: null,
};
const OVERVIEW = {
  pending_sellers: 0,
  disputes: 0,
  flagged: 0,
  held_reviews: 0,
  returns_waiting: 0,
};

afterEach(() => {
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
  vi.restoreAllMocks();
});

async function openPopup(user: ReturnType<typeof userEvent.setup>) {
  const nav = await screen.findByRole("navigation", { name: "Account" });
  await user.click(within(nav).getByRole("link", { name: "Sign in" }));
  return screen.findByRole("dialog", { name: "Sign in to Cartmandu" });
}

describe("admin sign-in with two-step codes", () => {
  it("asks for the app code after the password, then signs in", async () => {
    const bodies: unknown[] = [];
    mockApi({
      "POST /api/v1/auth/login": async (request) => {
        const body = (await request.json()) as { code?: string };
        bodies.push(body);
        if (!body.code) return problem(401, "two_factor_required");
        if (body.code !== "123456") return problem(401, "two_factor_invalid");
        document.cookie = "tcn_csrf=csrf-token-123; path=/";
        return json(ADMIN);
      },
    });
    const user = userEvent.setup();
    renderApp("/products");
    const dialog = await openPopup(user);
    await user.click(await within(dialog).findByRole("radio", { name: "Email" }));
    await user.type(within(dialog).getByLabelText("Email address"), "admin@example.com");
    await user.type(within(dialog).getByLabelText("Password"), "correct-horse-battery");
    await user.click(within(dialog).getByRole("button", { name: "Sign in" }));

    const code = await within(dialog).findByLabelText("Code from the app (or a recovery code)");
    await user.type(code, "000000");
    await user.click(within(dialog).getByRole("button", { name: "Sign in" }));
    expect(await within(dialog).findByText(/That code is not right/)).toBeVisible();

    await user.clear(code);
    await user.type(code, "123456");
    await user.click(within(dialog).getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(bodies).toHaveLength(3);
    expect(bodies[2]).toMatchObject({ email: "admin@example.com", code: "123456" });
  });
});

describe("two-step settings", () => {
  it("sets up the app and shows the recovery codes once", async () => {
    document.cookie = "tcn_csrf=csrf-token-123; path=/";
    let enabled = false;
    const { requests } = mockApi({
      "GET /api/v1/auth/me": () => json(ADMIN),
      "GET /api/v1/auth/2fa": () => json({ enabled, recovery_codes_left: enabled ? 10 : 0 }),
      "POST /api/v1/auth/2fa/setup": () =>
        json({
          secret: "JBSWY3DPEHPK3PXP",
          otpauth_uri: "otpauth://totp/Cartmandu%3Aadmin%40example.com?secret=JBSWY3DPEHPK3PXP",
        }),
      "POST /api/v1/auth/2fa/enable": () => {
        enabled = true;
        return json({ codes: ["aaaa1111-bbbb2222", "cccc3333-dddd4444"] });
      },
    });
    const user = userEvent.setup();
    renderApp("/account");
    const section = await screen.findByRole("region", { name: "Two-step sign-in" });
    await user.click(await within(section).findByRole("button", { name: "Set it up" }));
    expect(await within(section).findByText("JBSWY3DPEHPK3PXP")).toBeVisible();
    expect(within(section).getByRole("link", { name: "open in the app" })).toHaveAttribute(
      "href",
      expect.stringMatching(/^otpauth:\/\/totp\//),
    );
    await user.type(within(section).getByLabelText(/Code from the app/), "654321");
    await user.click(within(section).getByRole("button", { name: "Turn on" }));
    expect(await within(section).findByText("aaaa1111-bbbb2222")).toBeVisible();
    expect(await within(section).findByText(/10 recovery codes left/)).toBeVisible();
    const enable = requests.find((r) => new URL(r.url).pathname === "/api/v1/auth/2fa/enable");
    expect(await enable!.json()).toEqual({ code: "654321" });
  });
});

describe("admin users", () => {
  it("lists accounts and deactivates one with a reason", async () => {
    document.cookie = "tcn_csrf=csrf-token-123; path=/";
    const buyer = {
      id: "u2",
      email: "maya@example.com",
      phone: null,
      full_name: "Maya Gurung",
      role: "buyer",
      is_active: true,
      created_at: "2026-11-01T00:00:00Z",
      business_name: null,
      two_factor: false,
    };
    const { requests } = mockApi({
      "GET /api/v1/auth/me": () => json(ADMIN),
      "GET /api/v1/admin/overview": () => json(OVERVIEW),
      "GET /api/v1/admin/users": () => json({ items: [buyer], total: 1, next_offset: null }),
      "POST /api/v1/admin/users/u2/deactivate": () => json({ ...buyer, is_active: false }),
    });

    const user = userEvent.setup();
    renderApp("/admin/users");
    expect(await screen.findByText("Maya Gurung")).toBeVisible();
    await user.click(screen.getByRole("button", { name: /^Maya Gurung/ }));
    await user.click(screen.getByRole("button", { name: "Deactivate" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Enter at least three characters.");
    await user.type(screen.getByRole("textbox", { name: /Why deactivate/ }), "Abusive messages");
    await user.click(screen.getByRole("button", { name: "Deactivate" }));
    await waitFor(() =>
      expect(requests.some((r) => r.url.endsWith("/api/v1/admin/users/u2/deactivate"))).toBe(true),
    );
    const post = requests.find((r) => r.url.endsWith("/deactivate"));
    expect(await post!.json()).toEqual({ reason: "Abusive messages" });
  });
});
