import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { safeNext } from "../features/auth/login/safeNext";
import { json, mockApi, problem } from "./mockApi";
import { renderApp } from "./renderApp";

const BUYER = {
  id: "00000000-0000-4000-8000-000000000011",
  email: null,
  full_name: "Maya Gurung",
  role: "buyer",
  is_guest: false,
  seller_profile: null,
};
const SELLER = {
  ...BUYER,
  email: "hari@example.com",
  full_name: "Hari Seller",
  role: "seller",
  seller_profile: { business_name: "Hamro Juta Pasal", verification_status: "verified" },
};

afterEach(() => {
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

function signedIn(user: object, isNew = false) {
  return () => {
    document.cookie = "tcn_csrf=csrf-token-123; path=/";
    return json({ user, is_new: isNew });
  };
}

async function openPopup(user: ReturnType<typeof userEvent.setup>) {
  const nav = await screen.findByRole("navigation", { name: "Account" });
  await user.click(within(nav).getByRole("link", { name: "Sign in" }));
  return screen.findByRole("dialog", { name: "Sign in to Cartmandu" });
}

function codeBoxes() {
  return Array.from({ length: 6 }, (_, i) => screen.getByLabelText(`Digit ${i + 1} of 6`));
}

describe("sign-in popup", () => {
  it("switches forms in place and keeps the draft until the dialog closes", async () => {
    mockApi();
    const user = userEvent.setup();
    const { router } = renderApp("/products");
    const panel = within(await openPopup(user));
    await user.click(panel.getByRole("link", { name: "Create an account" }));
    expect(panel.getByRole("heading", { name: "Create an account" })).toHaveFocus();
    await user.type(panel.getByLabelText("Full name"), "Maya Gurung");
    await user.type(panel.getByLabelText("Email"), "maya@example.com");
    await user.type(panel.getByLabelText("Password"), "my-draft");
    await user.click(panel.getByRole("link", { name: "Sign in" }));
    expect(panel.getByLabelText("Email address")).toHaveValue("maya@example.com");
    expect(panel.getByLabelText("Password")).toHaveValue("");
    await user.click(panel.getByRole("link", { name: "Create an account" }));
    expect(panel.getByLabelText("Full name")).toHaveValue("Maya Gurung");
    expect(router.state.location.pathname).toBe("/products");
    await user.keyboard("{Escape}");
    const fresh = within(await openPopup(user));
    await user.click(fresh.getByRole("link", { name: "Create an account" }));
    expect(fresh.getByLabelText("Password")).toHaveValue("");
  });

  it("opens over the page from the header and closes with Escape", async () => {
    mockApi();
    const user = userEvent.setup();

    renderApp("/products");
    const dialog = await openPopup(user);

    expect(dialog).toHaveAttribute("aria-modal", "true");
    // The page underneath is still the products page.
    expect(screen.queryByRole("heading", { level: 1, name: "Sign in to Cartmandu" })).toBeNull();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("closes with the close button", async () => {
    mockApi();
    const user = userEvent.setup();

    renderApp("/");
    await openPopup(user);
    await user.click(screen.getByRole("button", { name: "Close" }));

    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("says no SMS is sent before asking for a number", async () => {
    mockApi();
    const user = userEvent.setup();

    renderApp("/products");
    const dialog = await openPopup(user);

    expect(
      await within(dialog).findByRole("textbox", { name: "Mobile number" }),
    ).toHaveAccessibleDescription(/no real SMS is sent/);
    expect(dialog).not.toHaveTextContent(/We'll text/);
  });

  it("signs in with a texted code and stays on the page", async () => {
    const { requests } = mockApi({
      "POST /api/v1/auth/otp/request": () => json({ resend_after: 30 }, 202),
      "POST /api/v1/auth/otp/verify": signedIn(BUYER),
    });
    const user = userEvent.setup();

    renderApp("/products");
    const dialog = await openPopup(user);
    await user.type(
      await within(dialog).findByRole("textbox", { name: "Mobile number" }),
      "+977 98410 00001",
    );
    await user.click(within(dialog).getByRole("button", { name: "Send code" }));

    expect(await within(dialog).findByText("+977 9841000001")).toBeVisible();
    expect(codeBoxes()[0]).toHaveFocus();
    expect(within(dialog).getByText("Resend in 0:30")).toBeVisible();
    await user.keyboard("482917");

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(await screen.findByRole("button", { name: "Hi, Maya My account" })).toBeVisible();
    const sent = requests.find((r) => r.url.endsWith("/otp/request"))!;
    expect(await sent.json()).toEqual({ phone: "9841000001" });
    const verify = requests.find((r) => r.url.endsWith("/otp/verify"))!;
    expect(await verify.json()).toEqual({
      phone: "9841000001",
      code: "482917",
      full_name: null,
      remember: true,
    });
  });

  it("asks a new number for a name, then creates the account", async () => {
    let calls = 0;
    const { requests } = mockApi({
      "POST /api/v1/auth/otp/request": () => json({ resend_after: 30 }, 202),
      "POST /api/v1/auth/otp/verify": () =>
        ++calls === 1 ? problem(422, "name_required") : signedIn(BUYER, true)(),
    });
    const user = userEvent.setup();

    renderApp("/");
    const dialog = await openPopup(user);
    await user.type(
      await within(dialog).findByRole("textbox", { name: "Mobile number" }),
      "9841000001",
    );
    await user.click(within(dialog).getByRole("button", { name: "Send code" }));
    await within(dialog).findByText("+977 9841000001");
    await user.keyboard("482917");

    expect(await within(dialog).findByText("Welcome to Cartmandu")).toBeVisible();
    await user.type(within(dialog).getByLabelText("Full name"), "Maya Gurung");
    await user.click(within(dialog).getByRole("button", { name: "Create account & sign in" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const second = requests.filter((r) => r.url.endsWith("/otp/verify"))[1]!;
    expect(await second.json()).toMatchObject({ code: "482917", full_name: "Maya Gurung" });
  });

  it("rejects a bad number without calling the API", async () => {
    const { requests } = mockApi();
    const user = userEvent.setup();

    renderApp("/");
    const dialog = await openPopup(user);
    await user.type(
      await within(dialog).findByRole("textbox", { name: "Mobile number" }),
      "8841000001",
    );
    await user.click(within(dialog).getByRole("button", { name: "Send code" }));

    expect(
      within(dialog).getByText("Enter a valid 10-digit mobile number starting with 9."),
    ).toBeVisible();
    expect(within(dialog).getByRole("textbox", { name: "Mobile number" })).toHaveFocus();
    expect(requests.some((r) => r.url.endsWith("/otp/request"))).toBe(false);
  });

  it("clears the boxes after a wrong code", async () => {
    mockApi({
      "POST /api/v1/auth/otp/request": () => json({ resend_after: 30 }, 202),
      "POST /api/v1/auth/otp/verify": () => problem(400, "code_invalid"),
    });
    const user = userEvent.setup();

    renderApp("/");
    const dialog = await openPopup(user);
    await user.type(
      await within(dialog).findByRole("textbox", { name: "Mobile number" }),
      "9841000001",
    );
    await user.click(within(dialog).getByRole("button", { name: "Send code" }));
    await within(dialog).findByText("+977 9841000001");
    await user.keyboard("111111");

    expect(
      await within(dialog).findByText("That code didn't match. Check the SMS and try again."),
    ).toBeVisible();
    expect(codeBoxes().map((box) => (box as HTMLInputElement).value)).toEqual(Array(6).fill(""));
    expect(codeBoxes()[0]).toHaveFocus();
  });

  it("says when the code is incomplete", async () => {
    const { requests } = mockApi({
      "POST /api/v1/auth/otp/request": () => json({ resend_after: 30 }, 202),
    });
    const user = userEvent.setup();

    renderApp("/");
    const dialog = await openPopup(user);
    await user.type(
      await within(dialog).findByRole("textbox", { name: "Mobile number" }),
      "9841000001",
    );
    await user.click(within(dialog).getByRole("button", { name: "Send code" }));
    await within(dialog).findByText("+977 9841000001");
    await user.keyboard("482");
    await user.click(within(dialog).getByRole("button", { name: "Verify & sign in" }));

    expect(within(dialog).getByText("Enter all 6 digits.")).toBeVisible();
    expect(requests.some((r) => r.url.endsWith("/otp/verify"))).toBe(false);
  });

  it("fills every box from a pasted code, and Backspace goes back", async () => {
    const { requests } = mockApi({
      "POST /api/v1/auth/otp/request": () => json({ resend_after: 30 }, 202),
      "POST /api/v1/auth/otp/verify": signedIn(BUYER),
    });
    const user = userEvent.setup();

    renderApp("/");
    const dialog = await openPopup(user);
    await user.type(
      await within(dialog).findByRole("textbox", { name: "Mobile number" }),
      "9841000001",
    );
    await user.click(within(dialog).getByRole("button", { name: "Send code" }));
    await within(dialog).findByText("+977 9841000001");

    await user.keyboard("48");
    expect(codeBoxes()[2]).toHaveFocus();
    await user.keyboard("{Backspace}");
    expect(codeBoxes()[1]).toHaveFocus();
    expect((codeBoxes()[1] as HTMLInputElement).value).toBe("");
    await user.keyboard("{ArrowLeft}");
    expect(codeBoxes()[0]).toHaveFocus();

    fireEvent.paste(codeBoxes()[0]!, { clipboardData: { getData: () => "48 29 17" } });

    // A full paste submits on its own.
    await waitFor(() => expect(requests.some((r) => r.url.endsWith("/otp/verify"))).toBe(true));
    const verify = requests.find((r) => r.url.endsWith("/otp/verify"))!;
    expect(await verify.json()).toMatchObject({ code: "482917" });
  });

  it("lets the number be changed", async () => {
    mockApi({ "POST /api/v1/auth/otp/request": () => json({ resend_after: 30 }, 202) });
    const user = userEvent.setup();

    renderApp("/");
    const dialog = await openPopup(user);
    await user.type(
      await within(dialog).findByRole("textbox", { name: "Mobile number" }),
      "9841000001",
    );
    await user.click(within(dialog).getByRole("button", { name: "Send code" }));
    await user.click(await within(dialog).findByRole("button", { name: "Change" }));

    expect(within(dialog).getByRole("textbox", { name: "Mobile number" })).toHaveValue(
      "9841000001",
    );
  });

  it("sends staff to their own area", async () => {
    mockApi({
      "POST /api/v1/auth/login": () => {
        document.cookie = "tcn_csrf=csrf-token-123; path=/";
        return json(SELLER);
      },
    });
    const user = userEvent.setup();

    renderApp("/products");
    const dialog = await openPopup(user);
    await user.click(await within(dialog).findByRole("radio", { name: "Email" }));
    await user.type(within(dialog).getByLabelText("Email address"), "hari@example.com");
    await user.type(within(dialog).getByLabelText("Password"), "correct-horse-battery");
    await user.click(within(dialog).getByRole("button", { name: "Sign in" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(await screen.findByRole("button", { name: "Hi, Hari My account" })).toBeVisible();
  });

  it("emails a reset link from 'Forgot password?'", async () => {
    const { requests } = mockApi({
      "POST /api/v1/auth/password/forgot": () => json(null, 202),
    });
    const user = userEvent.setup();

    renderApp("/");
    const dialog = await openPopup(user);
    await user.click(await within(dialog).findByRole("radio", { name: "Email" }));
    await user.type(within(dialog).getByLabelText("Email address"), "sita@example.com");
    await user.click(within(dialog).getByRole("button", { name: "Forgot password?" }));

    expect(within(dialog).getByRole("heading", { name: "Reset your password" })).toBeVisible();
    expect(within(dialog).getByLabelText("Email address")).toHaveValue("sita@example.com");
    await user.click(within(dialog).getByRole("button", { name: "Send reset link" }));

    expect(
      await within(dialog).findByText(/If an account uses sita@example.com, a reset link/),
    ).toBeVisible();
    const sent = requests.find((r) => r.url.endsWith("/password/forgot"))!;
    expect(await sent.json()).toEqual({ email: "sita@example.com" });
  });
});

describe("after asking for a reset link", () => {
  it.each([
    [true, /look in your spam folder too/, /Demo: no real email/],
    [false, /Demo: no real email/, /look in your spam folder/],
  ])("says where to look (real emails: %s)", async (real, shown, hidden) => {
    mockApi({
      "GET /api/v1/site/policies": () =>
        json({ phone_sign_in: false, password_reset: true, real_emails: real }),
      "POST /api/v1/auth/password/forgot": () => json(null, 202),
    });
    const user = userEvent.setup();

    renderApp("/login?forgot=1");
    await user.type(await screen.findByLabelText("Email address"), "sita@example.com");
    await user.click(screen.getByRole("button", { name: "Send reset link" }));

    expect(await screen.findByText(shown)).toBeVisible();
    expect(screen.queryByText(hidden)).not.toBeInTheDocument();
  });
});

describe("where no messages are sent", () => {
  const SILENT = {
    "GET /api/v1/site/policies": () => json({ phone_sign_in: false, password_reset: false }),
  };

  it("offers only the ways that work", async () => {
    const { requests } = mockApi(SILENT);

    renderApp("/login");

    expect(await screen.findByLabelText("Email address")).toBeVisible();
    await waitFor(() => expect(requests.some((r) => r.url.endsWith("/policies"))).toBe(true));
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Send code" })).not.toBeInTheDocument();
  });

  it("says what to do about a forgotten password instead of sending a link", async () => {
    mockApi(SILENT);
    const user = userEvent.setup();

    renderApp("/login");
    await user.click(await screen.findByRole("button", { name: "Forgot password?" }));

    expect(screen.getByText(/a password can't be reset here\. Create a new account/)).toBeVisible();
    expect(screen.queryByText(/Continue with Google/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Send reset link" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Back to sign in" }));
    expect(screen.getByLabelText("Password")).toBeVisible();
  });

  it("names Google as a way in, where it is one", async () => {
    mockApi({
      ...SILENT,
      "GET /api/v1/auth/google/config": () => json({ client_id: "test.example" }),
    });
    const user = userEvent.setup();

    renderApp("/login");
    await user.click(await screen.findByRole("button", { name: "Forgot password?" }));

    expect(await screen.findByText(/"Continue with Google" opens it/)).toBeVisible();
  });

  it("claims nothing about a forgotten password while the shop doesn't answer", async () => {
    let up = false;
    mockApi({
      "GET /api/v1/site/policies": () =>
        up ? json({ phone_sign_in: true, password_reset: true }) : problem(503, "unavailable"),
    });
    const user = userEvent.setup();

    renderApp("/login?forgot=1");

    expect(await screen.findByRole("alert")).toHaveTextContent("Check your connection");
    expect(screen.queryByText(/a password can't be reset here/)).not.toBeInTheDocument();
    up = true;
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("button", { name: "Send reset link" })).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("offers no way that it doesn't know to work", async () => {
    mockApi({ "GET /api/v1/site/policies": () => problem(503, "unavailable") });

    renderApp("/login");

    expect(await screen.findByLabelText("Email address")).toBeVisible();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  });
});

it("opens the page for a new link straight from the app", async () => {
  mockApi();
  renderApp("/login?forgot=1");
  expect(await screen.findByRole("button", { name: "Send reset link" })).toBeVisible();
});

describe("a link from the app that needs an account", () => {
  const CART = "/login?next=%2Fcart";

  it("goes on after signing in", async () => {
    mockApi({
      "POST /api/v1/auth/login": () => json({ ...BUYER, email: "maya@example.com" }),
    });
    const user = userEvent.setup();
    const { router } = renderApp(CART);
    await user.click(await screen.findByRole("radio", { name: "Email" }));
    await user.type(screen.getByLabelText("Email address"), "maya@example.com");
    await user.type(screen.getByLabelText("Password"), "correct-horse-9");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/cart"));
  });

  it("goes straight on for somebody who is signed in", async () => {
    document.cookie = "tcn_csrf=csrf-token-123; path=/";
    mockApi({ "GET /api/v1/auth/me": () => json(BUYER) });
    const { router } = renderApp(CART);
    await waitFor(() => expect(router.state.location.pathname).toBe("/cart"));
    expect(router.state.historyAction).toBe("REPLACE");
  });

  it("keeps the whole address of a page that asks for an account", async () => {
    mockApi();
    const { router } = renderApp("/account?tab=1#privacy");
    await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
    expect(router.state.location.state).toEqual({ from: "/account?tab=1#privacy" });
  });
});

describe("reset password page", () => {
  afterEach(() => window.history.replaceState(null, "", "/"));

  it("sets a new password from the link and drops the token from the address", async () => {
    window.history.replaceState(null, "", "/reset-password#token=abcdefghijklmnopqrstuvwxyz0123");
    const { requests } = mockApi({ "POST /api/v1/auth/password/reset": () => json(null, 204) });
    const user = userEvent.setup();

    renderApp("/reset-password");
    await user.type(await screen.findByLabelText("New password"), "a-brand-new-secret");
    expect(window.location.hash).toBe("");
    await user.click(screen.getByRole("button", { name: "Save password" }));

    expect(await screen.findByRole("heading", { name: "Password changed" })).toBeVisible();
    const sent = requests.find((r) => r.url.endsWith("/password/reset"))!;
    expect(await sent.json()).toEqual({
      token: "abcdefghijklmnopqrstuvwxyz0123",
      password: "a-brand-new-secret",
    });
  });

  it("checks the length first", async () => {
    window.history.replaceState(null, "", "/reset-password#token=abcdefghijklmnopqrstuvwxyz0123");
    const { requests } = mockApi();
    const user = userEvent.setup();

    renderApp("/reset-password");
    await user.type(await screen.findByLabelText("New password"), "short");
    await user.click(screen.getByRole("button", { name: "Save password" }));

    expect(screen.getByRole("alert")).toHaveTextContent("Use 8 to 128 characters");
    expect(requests.some((r) => r.url.endsWith("/password/reset"))).toBe(false);
  });

  it("offers a new link when this one is used up", async () => {
    window.history.replaceState(null, "", "/reset-password#token=abcdefghijklmnopqrstuvwxyz0123");
    mockApi({ "POST /api/v1/auth/password/reset": () => problem(400, "reset_invalid") });
    const user = userEvent.setup();

    renderApp("/reset-password");
    await user.type(await screen.findByLabelText("New password"), "a-brand-new-secret");
    await user.click(screen.getByRole("button", { name: "Save password" }));

    expect(
      await screen.findByText("This reset link has expired or was already used."),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "Ask for a new link" })).toBeVisible();
  });

  it("explains a link without a token", async () => {
    mockApi();

    renderApp("/reset-password");

    expect(
      await screen.findByText("This reset link has expired or was already used."),
    ).toBeVisible();
  });
});

describe("safeNext", () => {
  it.each([
    ["/orders", "/orders"],
    ["/products?category=shoes", "/products?category=shoes"],
    ["//evil.example", null],
    ["/\\evil.example", null],
    ["https://evil.example", null],
    ["/\t/evil.example", null],
    ["", null],
    [null, null],
  ])("%s -> %s", (input, expected) => {
    expect(safeNext(input)).toBe(expected);
  });
});
