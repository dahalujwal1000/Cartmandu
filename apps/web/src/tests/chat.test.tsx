import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { json, mockApi } from "./mockApi";
import { renderApp } from "./renderApp";

/** Chat with the seller (Nepal roadmap N14). */

afterEach(() => {
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

const person = (role: string, name: string) => ({
  id: `${role}1`,
  email: `${role}@example.com`,
  full_name: name,
  role,
  is_guest: false,
  seller_profile:
    role === "seller" ? { business_name: "Patan Mart", verification_status: "verified" } : null,
});

const THREAD = {
  id: "t1",
  role: "buyer",
  other_name: "Patan Mart",
  seller_id: "s1",
  shop_slug: "patan-mart",
  product_slug: "kettle",
  product_name: "Electric Kettle",
  order_id: null,
  order_number: null,
  last_message: "Yes, 220V.",
  last_message_at: "2026-12-15T05:00:00Z",
  unread: 1,
};

const MESSAGES = [
  {
    id: "m1",
    mine: true,
    sender_role: "buyer",
    body: "Is it 220V? Call [phone hidden]",
    masked: true,
    removed: false,
    reported: false,
    created_at: "2026-12-15T04:58:00Z",
  },
  {
    id: "m2",
    mine: false,
    sender_role: "seller",
    body: "Pay me on my wallet, cheaper",
    masked: false,
    removed: false,
    reported: false,
    created_at: "2026-12-15T05:00:00Z",
  },
];

describe("buyer messages", () => {
  it("lists conversations with what is unread", async () => {
    document.cookie = "tcn_csrf=csrf-token-123; path=/";
    mockApi({
      "GET /api/v1/auth/me": () => json(person("buyer", "Maya Gurung")),
      "GET /api/v1/chat/threads": () => json({ items: [THREAD], unread_total: 1 }),
    });
    renderApp("/messages");

    expect(await screen.findByRole("heading", { level: 1, name: "Messages" })).toBeVisible();
    const link = await screen.findByRole("link", { name: /Patan Mart/ });
    expect(link).toHaveAttribute("href", "/messages/t1");
    expect(link).toHaveTextContent("About Electric Kettle");
    expect(link).toHaveTextContent("1 unread");
    expect(screen.getByRole("link", { name: "Messages, 1 unread" })).toBeVisible();
  });

  it("shows a conversation, sends a message and reports the seller's", async () => {
    document.cookie = "tcn_csrf=csrf-token-123; path=/";
    const { requests } = mockApi({
      "GET /api/v1/auth/me": () => json(person("buyer", "Maya Gurung")),
      "GET /api/v1/chat/threads": () => json({ items: [THREAD], unread_total: 0 }),
      "GET /api/v1/chat/threads/t1": () =>
        json({ thread: { ...THREAD, unread: 0 }, messages: MESSAGES, poll_seconds: 15 }),
      "POST /api/v1/chat/threads/t1/messages": () =>
        json({ ...MESSAGES[0], id: "m3", body: "Thanks", masked: false }, 201),
      "POST /api/v1/chat/messages/m2/report": () => json(null),
    });
    const user = userEvent.setup();
    renderApp("/messages/t1");

    expect(await screen.findByRole("heading", { level: 1, name: "Patan Mart" })).toBeVisible();
    const log = screen.getByRole("log", { name: "Conversation" });
    expect(log).toHaveTextContent("Is it 220V? Call [phone hidden]");
    expect(within(log).getByText(/Contact details were hidden/)).toBeVisible();
    expect(screen.getByText(/Keep payment in Cartmandu/)).toBeVisible();

    await user.type(screen.getByLabelText("Your message"), "Thanks");
    await user.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() =>
      expect(requests.some((r) => r.method === "POST" && r.url.endsWith("/messages"))).toBe(true),
    );
    const sent = requests.find((r) => r.method === "POST" && r.url.endsWith("/messages"))!;
    expect(await sent.json()).toEqual({ body: "Thanks" });

    // Your own messages cannot be reported: only the seller's has the button.
    expect(within(log).getAllByRole("button", { name: "Report this message" })).toHaveLength(1);
    await user.click(within(log).getByRole("button", { name: "Report this message" }));
    await user.type(screen.getByLabelText("What is wrong?"), "Asked me to pay outside");
    await user.click(screen.getByRole("button", { name: "Send report" }));
    expect(await screen.findByText("Reported. Cartmandu will look at it.")).toBeVisible();
    const reported = requests.find((r) => r.url.endsWith("/report"))!;
    expect(await reported.json()).toEqual({ reason: "Asked me to pay outside" });
  });
});

describe("the conversation page", () => {
  const routes = {
    "GET /api/v1/auth/me": () => json(person("buyer", "Maya Gurung")),
    "GET /api/v1/chat/threads": () => json({ items: [THREAD], unread_total: 0 }),
    "GET /api/v1/chat/threads/t1": () =>
      json({ thread: { ...THREAD, unread: 0 }, messages: MESSAGES, poll_seconds: 15 }),
  };

  it("has no footer under the box you write in, unlike the list of conversations", async () => {
    document.cookie = "tcn_csrf=csrf-token-123; path=/";
    mockApi(routes);
    const { router } = renderApp("/messages");
    await screen.findByRole("link", { name: /Patan Mart/ });
    expect(screen.getByRole("contentinfo")).toBeInTheDocument();

    await act(() => router.navigate("/messages/t1"));

    expect(await screen.findByLabelText("Your message")).toBeVisible();
    expect(screen.queryByRole("contentinfo")).not.toBeInTheDocument();
  });

  it("scrolls the conversation to the newest message, not the page", async () => {
    document.cookie = "tcn_csrf=csrf-token-123; path=/";
    mockApi(routes);
    const height = vi.spyOn(Element.prototype, "scrollHeight", "get").mockReturnValue(900);
    try {
      renderApp("/messages/t1");
      const log = await screen.findByRole("log", { name: "Conversation" });
      expect(log.scrollTop).toBe(900);
    } finally {
      height.mockRestore();
    }
  });
});

describe("admin chat reports", () => {
  it("removes a reported message with a reason", async () => {
    document.cookie = "tcn_csrf=csrf-token-123; path=/";
    let open = [
      {
        message_id: "m2",
        thread_id: "t1",
        sender_role: "seller",
        sender_name: "Sana Seller",
        buyer_name: "Maya Gurung",
        shop_name: "Patan Mart",
        body: "Pay me on my wallet, cheaper",
        reason: "Asked me to pay outside",
        reported_at: "2026-12-15T05:01:00Z",
        context: [MESSAGES[0]],
      },
    ];
    const { requests } = mockApi({
      "GET /api/v1/auth/me": () => json(person("admin", "Asha Admin")),
      "GET /api/v1/admin/overview": () => json({}),
      "GET /api/v1/admin/chat-reports": () => json(open),
      "POST /api/v1/admin/chat-reports/m2": () => {
        open = [];
        return json(null);
      },
    });
    const user = userEvent.setup();
    renderApp("/admin/chat-reports");

    const card = await screen.findByRole("article", { name: /Patan Mart/ });
    expect(card).toHaveTextContent("Pay me on my wallet, cheaper");
    expect(card).toHaveTextContent("Asked me to pay outside");
    await user.type(
      within(card).getByLabelText("Reason (kept in the audit log)"),
      "Off-platform payment",
    );
    await user.click(within(card).getByRole("button", { name: "Remove message" }));

    expect(await screen.findByText("No reported messages.")).toBeVisible();
    const decided = requests.find((r) => r.url.endsWith("/chat-reports/m2"))!;
    expect(await decided.json()).toEqual({ decision: "remove", reason: "Off-platform payment" });
  });
});

describe("message the seller from an order", () => {
  it("opens the conversation about that order", async () => {
    document.cookie = "tcn_csrf=csrf-token-123; path=/";
    const item = {
      id: "oi1",
      offer_id: "o1",
      product_slug: "kettle",
      name_en: "Electric Kettle",
      name_ne: null,
      image: null,
      variant_attributes: {},
      unit_price_paisa: 200000,
      quantity: 1,
      line_total_paisa: 200000,
    };
    const { requests } = mockApi({
      "GET /api/v1/auth/me": () => json(person("buyer", "Maya Gurung")),
      "GET /api/v1/orders/ord1": () =>
        json({
          id: "ord1",
          number: "CM-001001-1",
          checkout_id: "c1",
          placed_at: "2026-12-07T14:30:00Z",
          status: "COD_PENDING",
          payment_method: "cod",
          seller_id: "s1",
          seller_name: "Patan Mart",
          item_count: 1,
          total_paisa: 200000,
          first_item: item,
          items: [item],
          subtotal_paisa: 200000,
          delivery_fee_paisa: 0,
          discount_paisa: 0,
          deposit_paisa: 0,
          ships_from_district: "Kathmandu",
          earliest_date: "2026-12-08",
          latest_date: "2026-12-09",
          address: {
            recipient_name: "Maya",
            phone: "9800000001",
            province: "Bagmati",
            district: "Lalitpur",
            municipality: "Lalitpur",
            ward: 3,
            tole: "Pulchowk",
            landmark: null,
            lat: null,
            lng: null,
            quality_flags: [],
          },
          events: [{ status: "PLACED", at: "2026-12-07T14:30:00Z", by: "buyer", reason: null }],
          can_cancel: true,
        }),
      "POST /api/v1/chat/threads": () =>
        json({
          ...THREAD,
          order_id: "ord1",
          order_number: "CM-001001-1",
          product_slug: null,
          product_name: null,
        }),
      "GET /api/v1/chat/threads/t1": () =>
        json({
          thread: { ...THREAD, order_id: "ord1", order_number: "CM-001001-1", product_name: null },
          messages: [],
          poll_seconds: 15,
        }),
    });
    const user = userEvent.setup();
    renderApp("/orders/ord1");

    await user.click(await screen.findByRole("button", { name: "Message Patan Mart" }));

    expect(await screen.findByText("About order CM-001001-1")).toBeVisible();
    const started = requests.find((r) => r.method === "POST" && r.url.endsWith("/chat/threads"))!;
    expect(await started.json()).toEqual({ order_id: "ord1" });
  });
});
