import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { KIND_LOOK } from "../features/notifications/kinds";
import en from "../i18n/en.json";
import { json, mockApi, problem } from "./mockApi";
import { renderApp } from "./renderApp";

afterEach(() => {
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

const BUYER = {
  id: "u1",
  email: "sita@example.com",
  full_name: "Sita Buyer",
  role: "buyer",
  is_guest: false,
  seller_profile: null,
};

function note(id: string, kind: string, read = false) {
  return {
    id,
    kind,
    audience: kind.startsWith("seller.") ? "seller" : "buyer",
    order_id: `o-${id}`,
    order_number: `CM-001001-${id}`,
    created_at: "2026-12-09T05:00:00Z",
    read,
  };
}

function signedIn(user: object, routes: Record<string, (r: Request) => Response> = {}) {
  document.cookie = "tcn_csrf=csrf-token-123; path=/";
  return mockApi({ "GET /api/v1/auth/me": () => json(user), ...routes });
}

describe("notifications", () => {
  it("shows the unread count on the header bell", async () => {
    signedIn(BUYER, { "GET /api/v1/notifications/unread": () => json({ unread: 3 }) });

    renderApp("/");

    expect(await screen.findByRole("link", { name: "Notifications, 3 unread" })).toHaveAttribute(
      "href",
      "/notifications",
    );
  });

  it("has no bell for signed-out visitors", async () => {
    mockApi();
    renderApp("/");
    await screen.findAllByRole("link", { name: /cart/i });
    expect(screen.queryByRole("link", { name: /^Notifications/ })).toBeNull();
  });

  it("lists updates in words, marks one read when opened and goes to the order", async () => {
    let unread = 2;
    const { requests } = signedIn(BUYER, {
      "GET /api/v1/notifications": () =>
        json({
          items: [note("2", "buyer.order_shipped"), note("1", "buyer.order_confirmed", true)],
          total: 2,
          unread,
          next_offset: null,
        }),
      "POST /api/v1/notifications/2/read": () => {
        unread -= 1;
        return json(null, 204);
      },
      "GET /api/v1/orders/o-2": () => problem(404, "order_not_found"),
    });
    const user = userEvent.setup();

    renderApp("/notifications");

    const shipped = await screen.findByRole("button", {
      name: /Unread: Order CM-001001-2 is on its way/,
    });
    expect(
      screen.getByRole("button", { name: /Order CM-001001-1 is confirmed/ }),
    ).not.toHaveAccessibleName(/Unread/);

    await user.click(shipped);

    await waitFor(() =>
      expect(requests.some((r) => r.url.endsWith("/notifications/2/read"))).toBe(true),
    );
    expect(await screen.findByText("We could not find that order.")).toBeVisible(); // the order page
  });

  it("marks all read and sends sellers to their orders", async () => {
    const { requests } = signedIn(
      {
        ...BUYER,
        role: "seller",
        seller_profile: { business_name: "Pasal", verification_status: "verified" },
      },
      {
        "GET /api/v1/notifications": () =>
          json({ items: [note("3", "seller.new_order")], total: 1, unread: 1, next_offset: null }),
        "POST /api/v1/notifications/read": () => json(null, 204),
        "POST /api/v1/notifications/3/read": () => json(null, 204),
        "GET /api/v1/seller/orders": () => json({ items: [], total: 0, next_offset: null }),
      },
    );
    const user = userEvent.setup();

    renderApp("/notifications");
    const list = await screen.findByRole("list");
    expect(within(list).getByText("New order CM-001001-3 to ship.")).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Mark all as read" }));
    await waitFor(() =>
      expect(requests.some((r) => r.url.endsWith("/api/v1/notifications/read"))).toBe(true),
    );

    await user.click(within(list).getByText("New order CM-001001-3 to ship."));
    expect(await screen.findByRole("searchbox")).toHaveValue("CM-001001-3");
    expect(requests.some((r) => r.url.includes("/seller/orders?q=CM-001001-3"))).toBe(true);
  });

  it("groups updates by day, newest first", async () => {
    const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
    signedIn(BUYER, {
      "GET /api/v1/notifications": () =>
        json({
          items: [
            { ...note("3", "buyer.order_shipped"), created_at: daysAgo(0) },
            { ...note("2", "buyer.order_confirmed"), created_at: daysAgo(1) },
            note("1", "buyer.payment_received"),
          ],
          total: 3,
          unread: 0,
          next_offset: null,
        }),
    });

    renderApp("/notifications");

    const today = await screen.findByRole("region", { name: "Today" });
    expect(within(today).getByText(/Order CM-001001-3 is on its way/)).toBeVisible();
    const yesterday = screen.getByRole("region", { name: "Yesterday" });
    expect(within(yesterday).getByText(/Order CM-001001-2 is confirmed/)).toBeVisible();
    const older = screen.getByRole("region", { name: /^Wed,? 9 Dec \(23 Mangsir 2083 BS\)/ });
    expect(within(older).getByText(/your payment for order CM-001001-1/)).toBeVisible();
    // The day is in the heading; the line only needs the time.
    expect(within(older).getByText("10:45")).toBeVisible();
  });

  it("has an icon for every kind of update the app can word", () => {
    const kinds = Object.entries(en.notifications.kinds).flatMap(([who, texts]) =>
      Object.keys(texts).map((kind) => `${who}.${kind}`),
    );
    expect(kinds.filter((kind) => !(kind in KIND_LOOK))).toEqual([]);
  });

  it("does not bring up the demo's server log", async () => {
    signedIn(BUYER, {
      "GET /api/v1/notifications": () =>
        json({ items: [], total: 0, unread: 0, next_offset: null }),
    });
    renderApp("/notifications");
    await screen.findByText("Nothing yet. Order updates will appear here.");
    expect(screen.queryByText(/server log/i)).not.toBeInTheDocument();
  });

  it("says when there is nothing yet", async () => {
    signedIn(BUYER, {
      "GET /api/v1/notifications": () =>
        json({ items: [], total: 0, unread: 0, next_offset: null }),
    });
    renderApp("/notifications");
    expect(await screen.findByText("Nothing yet. Order updates will appear here.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Mark all as read" })).toBeNull();
  });
});
