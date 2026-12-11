import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { json, mockApi } from "./mockApi";
import { renderApp } from "./renderApp";

/** The admin report of searches that found nothing, and admin synonyms (Nepal roadmap N3). */

const ADMIN = {
  id: "a1",
  email: "admin@example.com",
  full_name: "Asha Admin",
  role: "admin",
  is_guest: false,
  seller_profile: null,
};
const MISSES = [
  { query: "joota", count: 7, last_seen: "2026-12-11T05:00:00Z" },
  { query: "dhakatopi", count: 2, last_seen: "2026-12-10T05:00:00Z" },
];
const SYNONYM = {
  id: "syn1",
  term: "chappal",
  expands_to: ["slippers", "sandals"],
  created_at: "2026-12-11T05:00:00Z",
};

afterEach(() => {
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

function admin(extra: Parameters<typeof mockApi>[0] = {}) {
  document.cookie = "tcn_csrf=csrf-token-123; path=/";
  return mockApi({
    "GET /api/v1/auth/me": () => json(ADMIN),
    "GET /api/v1/admin/overview": () =>
      json({ pending_sellers: 0, disputes: 0, flagged_orders: 0, held_reviews: 0 }),
    "GET /api/v1/admin/search-misses": () => json(MISSES),
    "GET /api/v1/admin/search-synonyms": () => json([SYNONYM]),
    ...extra,
  });
}

describe("searches with no results", () => {
  it("lists what shoppers could not find, most frequent first", async () => {
    admin();
    renderApp("/admin/searches");
    const table = await screen.findByRole("table", { name: "Searches with no results" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows[0]).toHaveTextContent("joota");
    expect(rows[0]).toHaveTextContent("7");
    expect(screen.getByRole("heading", { level: 1, name: "Searches" })).toBeInTheDocument();
  });

  it("adds a synonym from a miss, as comma-separated words", async () => {
    const { requests } = admin({
      "POST /api/v1/admin/search-synonyms": () =>
        json({ ...SYNONYM, id: "syn2", term: "joota", expands_to: ["shoes", "sneakers"] }, 201),
    });
    const user = userEvent.setup();
    renderApp("/admin/searches");
    const table = await screen.findByRole("table", { name: "Searches with no results" });
    const row = within(table).getAllByRole("row")[1]!;

    await user.type(
      within(row).getByRole("textbox", { name: "Also find, for joota" }),
      "shoes, sneakers",
    );
    await user.click(within(row).getByRole("button", { name: "Add synonym" }));

    await waitFor(() =>
      expect(requests.some((r) => r.method === "POST" && r.url.endsWith("/search-synonyms"))).toBe(
        true,
      ),
    );
    const sent = requests.find((r) => r.method === "POST")!;
    expect(await sent.json()).toEqual({ term: "joota", expands_to: ["shoes", "sneakers"] });
  });

  it("removes an existing synonym", async () => {
    const { requests } = admin({
      "DELETE /api/v1/admin/search-synonyms/syn1": () => new Response(null, { status: 204 }),
    });
    const user = userEvent.setup();
    renderApp("/admin/searches");
    const list = await screen.findByRole("list", { name: "Synonyms" });
    expect(list).toHaveTextContent("chappal → slippers, sandals");

    await user.click(within(list).getByRole("button", { name: "Remove chappal" }));

    await waitFor(() => expect(requests.some((r) => r.method === "DELETE")).toBe(true));
  });
});
