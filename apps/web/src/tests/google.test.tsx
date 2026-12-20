import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { json, mockApi, problem } from "./mockApi";
import { renderApp } from "./renderApp";

const CREDENTIAL = "header.payload.signature-from-google";
const BUYER = {
  id: "00000000-0000-4000-8000-000000000009",
  email: "maya@example.com",
  full_name: "Maya Gurung",
  role: "buyer",
  is_guest: false,
  seller_profile: null,
};
const SELLER = {
  ...BUYER,
  role: "seller",
  seller_profile: { business_name: "Gurung Dhaka Weaves", verification_status: "pending" },
};

/** A stand-in for Google Identity Services: its button hands over a fixed ID token. */
let initOptions: { client_id: string; context?: string } | null = null;
beforeEach(() => {
  vi.stubEnv("VITE_GOOGLE_ORIGINS", window.location.origin);
  initOptions = null;
  let callback: (response: { credential: string }) => void = () => {};
  window.google = {
    accounts: {
      id: {
        initialize: (options) => {
          initOptions = options;
          callback = options.callback;
        },
        renderButton: (parent) => {
          const button = document.createElement("button");
          button.type = "button";
          button.textContent = "Continue with Google";
          button.onclick = () => callback({ credential: CREDENTIAL });
          parent.appendChild(button);
        },
      },
    },
  };
});

afterEach(() => {
  vi.unstubAllEnvs();
  delete window.google;
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
  vi.restoreAllMocks();
});

const CONFIGURED = {
  "GET /api/v1/auth/google/config": () => json({ client_id: "test.apps.googleusercontent.com" }),
};

describe("continue with Google", () => {
  it("omits the provider on an unregistered development origin", async () => {
    vi.stubEnv("VITE_GOOGLE_ORIGINS", "http://localhost:8080");
    const { requests } = mockApi(CONFIGURED);
    renderApp("/login");
    await waitFor(() =>
      expect(requests.some((r) => r.url.endsWith("/auth/google/config"))).toBe(true),
    );
    expect(screen.queryByRole("button", { name: "Continue with Google" })).toBeNull();
  });
  it("is hidden when the server has no client ID", async () => {
    mockApi();

    renderApp("/login");

    expect(await screen.findByRole("textbox", { name: "Mobile number" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Continue with Google" })).not.toBeInTheDocument();
    expect(screen.queryByText("or continue with")).not.toBeInTheDocument();
  });

  it("signs a shopper in with the token Google gives", async () => {
    const { requests } = mockApi({
      ...CONFIGURED,
      "POST /api/v1/auth/google": () => {
        document.cookie = "tcn_csrf=csrf-token-123; path=/";
        return json({ user: BUYER, created: true });
      },
    });
    const user = userEvent.setup();

    renderApp("/login");
    await user.click(await screen.findByRole("button", { name: "Continue with Google" }));

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Hi, Maya, My account" })).toBeVisible(),
    );
    expect(initOptions?.client_id).toBe("test.apps.googleusercontent.com");
    const post = requests.find((r) => r.method === "POST")!;
    expect(await post.json()).toEqual({ credential: CREDENTIAL, role: "buyer", remember: true });
  });

  it("asks a new seller for business details before using Google", async () => {
    const { requests } = mockApi({
      ...CONFIGURED,
      "POST /api/v1/auth/google": () => {
        document.cookie = "tcn_csrf=csrf-token-123; path=/";
        return json({ user: SELLER, created: true });
      },
    });
    const user = userEvent.setup();

    renderApp("/register?as=seller");
    await user.click(await screen.findByRole("button", { name: "Continue with Google" }));
    await user.click(screen.getByRole("button", { name: "Create account" }));
    expect(screen.getByText("Enter your business name")).toBeVisible();
    expect(requests.some((r) => r.method === "POST")).toBe(false);

    await user.type(screen.getByLabelText("Business name"), "Gurung Dhaka Weaves");
    await user.type(screen.getByLabelText("PAN / VAT number"), "600000777");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    await waitFor(() => expect(requests.some((r) => r.method === "POST")).toBe(true));
    const post = requests.find((r) => r.method === "POST")!;
    expect(await post.json()).toEqual({
      credential: CREDENTIAL,
      role: "seller",
      business_name: "Gurung Dhaka Weaves",
      pan_vat_number: "600000777",
      remember: true,
    });
    expect(initOptions?.context).toBe("signup");
  });

  it("says when a Google account already has a shopper account", async () => {
    mockApi({
      ...CONFIGURED,
      "POST /api/v1/auth/google": () => {
        document.cookie = "tcn_csrf=csrf-token-123; path=/";
        return json({ user: BUYER, created: false });
      },
    });
    const user = userEvent.setup();

    renderApp("/register?as=seller");
    await user.click(await screen.findByRole("button", { name: "Continue with Google" }));
    await user.type(await screen.findByLabelText("Business name"), "Gurung Dhaka Weaves");
    await user.type(screen.getByLabelText("PAN / VAT number"), "600000777");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(
      await screen.findByText(
        /This Google account already has a Buyer account, so you are signed in to it\./,
      ),
    ).toBeVisible();
  });

  it("explains that staff accounts use their password", async () => {
    mockApi({
      ...CONFIGURED,
      "POST /api/v1/auth/google": () => problem(403, "google_not_allowed"),
    });
    const user = userEvent.setup();

    renderApp("/login");
    await user.click(await screen.findByRole("button", { name: "Continue with Google" }));

    expect(
      await screen.findByText("This account signs in with its email and password, not Google."),
    ).toBeVisible();
  });
});
