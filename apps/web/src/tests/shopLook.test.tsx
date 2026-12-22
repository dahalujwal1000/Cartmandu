import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { json, mockApi, problem } from "./mockApi";
import { renderApp } from "./renderApp";

/** The admin's side of festivals (ADR 0038): what the shop wears, and names for its sales. */

const ADMIN = {
  id: "00000000-0000-4000-8000-000000000009",
  email: "admin@example.com",
  full_name: "Asha Admin",
  role: "admin",
  is_guest: false,
  seller_profile: null,
};
const SALE = {
  id: "e1",
  slug: "chrismas-4939",
  name_en: "CHRISMAS",
  name_ne: null,
  starts_at: "2026-12-19T00:00:00Z",
  ends_at: "2026-12-26T00:00:00Z",
  status: "running",
  theme: "christmas",
  available_offers: 1,
  offer_count: 1,
  seller_count: 1,
};

/** The admin's shop, whose look changes when it is saved. */
function admin(look: string, extra: Parameters<typeof mockApi>[0] = {}) {
  let current = look;
  return mockApi({
    "GET /api/v1/auth/me": () => json(ADMIN),
    "GET /api/v1/admin/overview": () =>
      json({ pending_sellers: 0, disputes: 0, flagged_orders: 0, held_reviews: 0 }),
    "GET /api/v1/admin/sales": () => json([SALE]),
    "GET /api/v1/festival/look": () => json({ look: current }),
    "PUT /api/v1/admin/festival/look": async (request) => {
      current = ((await request.json()) as { look: string }).look;
      return json({ look: current });
    },
    ...extra,
  });
}
const row = () => screen.findByRole("region", { name: "Festival look" });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-20T14:00:00Z") });
  document.cookie = "tcn_csrf=csrf-token-123; path=/";
});
afterEach(() => {
  vi.useRealTimers();
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

describe("the festival look on the admin's sales page", () => {
  it.each([
    ["calendar", "2026-12-20", "Follows the calendar: Christmas until Fri 25 Dec."],
    ["calendar", "2027-01-12", "Follows the calendar: no festival now, Lhosar from Sun 24 Jan."],
    ["classic", "2026-12-20", "Off: the shop keeps Cartmandu's own look."],
    ["holi", "2026-12-20", "Always Holi, until you change it."],
  ])("%s on %s", async (look, day, text) => {
    vi.setSystemTime(new Date(day + "T06:00:00Z"));
    admin(look);
    renderApp("/admin/sales");
    expect(await within(await row()).findByText(text)).toBeVisible();
  });

  it("shows what the calendar brings next, and saves another choice", async () => {
    const { requests } = admin("calendar");
    const user = userEvent.setup();
    renderApp("/admin/sales");
    await user.click(await within(await row()).findByRole("button", { name: "Change look" }));
    const drawer = screen.getByRole("dialog", { name: "Festival look" });
    expect(within(drawer).getByRole("radio", { name: /^Follow the calendar/ })).toBeChecked();
    const next = within(drawer).getAllByRole("listitem");
    expect(next.map((item) => item.textContent)).toEqual([
      "Christmas: Sun 20 Dec to Fri 25 Dec",
      "Lhosar: Sat 26 Dec to Wed 30 Dec",
      "New Year: Thu 31 Dec to Fri 1 Jan",
      "Lhosar: Sun 24 Jan to Sun 7 Feb",
    ]);
    const save = within(drawer).getByRole("button", { name: "Save look" });
    expect(save).toBeDisabled(); // nothing to save yet

    await user.click(within(drawer).getByRole("radio", { name: /^Holi/ }));
    await user.click(save);
    expect(await screen.findByText("Saved. Always Holi, until you change it.")).toBeVisible();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(await within(await row()).findByText("Always Holi, until you change it.")).toBeVisible();
    const put = requests.find((r) => r.method === "PUT")!;
    expect(await put.json()).toEqual({ look: "holi" });
  });

  it("keeps the choice open when it could not be saved", async () => {
    admin("calendar", {
      "PUT /api/v1/admin/festival/look": () => problem(503, "unavailable"),
    });
    const user = userEvent.setup();
    renderApp("/admin/sales");
    await user.click(await within(await row()).findByRole("button", { name: "Change look" }));
    const drawer = screen.getByRole("dialog", { name: "Festival look" });
    await user.click(within(drawer).getByRole("radio", { name: /^No festival look/ }));
    await user.click(within(drawer).getByRole("button", { name: "Save look" }));
    expect(await within(drawer).findByRole("alert")).toBeVisible();
    expect(within(drawer).getByRole("radio", { name: /^No festival look/ })).toBeChecked();
  });

  it("never dresses the admin's own pages", async () => {
    admin("holi");
    renderApp("/admin/sales");
    await within(await row()).findByText("Always Holi, until you change it.");
    expect(document.querySelector(".festival-stripe")).toBeNull();
    // Not even their next visit, before it is known whose it is.
    expect(localStorage.getItem("cartmandu.look")).toBe("classic");
  });

  it("names the look in the audit log", async () => {
    const entry = (id: string, look: string) => ({
      id,
      at: "2026-12-20T09:00:00Z",
      actor_name: "Asha Admin",
      action: "festival_look_set",
      entity_type: "festival_look",
      entity_id: "00000000-0000-0000-0000-000000000001",
      label: "",
      details: { look, before: "classic" },
    });
    admin("calendar", {
      "GET /api/v1/admin/audit-log": () =>
        json({ items: [entry("a1", "holi"), entry("a2", "calendar")], next_cursor: null }),
    });
    renderApp("/admin/audit");
    expect(await screen.findByText("Changed the festival look: Holi")).toBeVisible();
    expect(screen.getByText("Changed the festival look: Follow the calendar")).toBeVisible();
  });
});

describe("a festival sale's name", () => {
  const english = () => screen.getByRole("textbox", { name: "Name (English)" });
  const nepali = () => screen.getByRole("textbox", { name: "Name (Nepali, optional)" });
  const dates = () => {
    fireEvent.change(screen.getByLabelText("Starts"), { target: { value: "2027-03-18T06:00" } });
    fireEvent.change(screen.getByLabelText("Ends"), { target: { value: "2027-03-22T23:00" } });
  };

  it("is written in both languages from the festival the dates fall on", async () => {
    admin("calendar");
    const user = userEvent.setup();
    renderApp("/admin/sales");
    await user.click(await screen.findByRole("button", { name: "Create sale" }));
    dates();
    expect(english()).toHaveValue("Holi Sale");
    expect(nepali()).toHaveValue("होली सेल");
    await user.click(screen.getByRole("radio", { name: /^Dashain/ }));
    expect(english()).toHaveValue("Dashain Sale");
    expect(nepali()).toHaveValue("दशैँ सेल");
    await user.click(screen.getByRole("radio", { name: /^Classic/ }));
    expect(english()).toHaveValue("");
  });

  it("keeps a name the admin typed, and offers the festival's", async () => {
    admin("calendar");
    const user = userEvent.setup();
    renderApp("/admin/sales");
    await user.click(await screen.findByRole("button", { name: "Create sale" }));
    await user.type(english(), "Colour Week");
    dates();
    expect(english()).toHaveValue("Colour Week");
    expect(nepali()).toHaveValue("होली सेल");
    await user.click(screen.getByRole("button", { name: "Use “Holi Sale”" }));
    expect(english()).toHaveValue("Holi Sale");
    expect(screen.queryByRole("button", { name: /^Use “/ })).toBeNull();
  });

  it("can be corrected while the sale runs", async () => {
    const { requests } = admin("calendar", {
      "PATCH /api/v1/admin/sales/e1/theme": () =>
        json({ ...SALE, name_en: "Christmas Sale", name_ne: "क्रिसमस सेल" }),
    });
    const user = userEvent.setup();
    renderApp("/admin/sales");
    await user.click(await screen.findByRole("button", { name: "Manage CHRISMAS" }));
    await user.click(screen.getByRole("button", { name: "Change name or theme" }));
    const save = screen.getByRole("button", { name: "Save changes" });
    expect(save).toBeDisabled(); // nothing to save yet
    await user.click(screen.getByRole("button", { name: "Use “Christmas Sale”" }));
    expect(english()).toHaveValue("Christmas Sale");
    await user.click(save);
    expect(await screen.findByText("Updated Christmas Sale.")).toBeVisible();
    await waitFor(() => expect(requests.some((r) => r.method === "PATCH")).toBe(true));
    expect(await requests.find((r) => r.method === "PATCH")!.json()).toEqual({
      theme: "christmas",
      name_en: "Christmas Sale",
      name_ne: "क्रिसमस सेल",
    });
  });

  it("follows a new theme while it is still the old festival's", async () => {
    const sale = { ...SALE, name_en: "Christmas Sale", name_ne: "हिउँदको सेल" };
    admin("calendar", { "GET /api/v1/admin/sales": () => json([sale]) });
    const user = userEvent.setup();
    renderApp("/admin/sales");
    await user.click(await screen.findByRole("button", { name: "Manage Christmas Sale" }));
    await user.click(screen.getByRole("button", { name: "Change name or theme" }));
    await user.click(screen.getByRole("radio", { name: /^New Year/ }));
    expect(english()).toHaveValue("New Year Sale");
    expect(nepali()).toHaveValue("हिउँदको सेल"); // written by the admin
  });

  it("is needed in English", async () => {
    const { requests } = admin("calendar");
    const user = userEvent.setup();
    renderApp("/admin/sales");
    await user.click(await screen.findByRole("button", { name: "Manage CHRISMAS" }));
    await user.click(screen.getByRole("button", { name: "Change name or theme" }));
    await user.clear(english());
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Give the sale an English name.");
    expect(requests.some((r) => r.method === "PATCH")).toBe(false);
  });
});
