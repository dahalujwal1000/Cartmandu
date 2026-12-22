import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { json, mockApi, problem } from "./mockApi";
import { renderApp } from "./renderApp";

afterEach(() => {
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
  vi.restoreAllMocks();
});

const ADMIN = {
  id: "a1",
  email: "admin@example.com",
  full_name: "Asha Admin",
  role: "admin",
  is_guest: false,
  seller_profile: null,
};
const OVERVIEW = { pending_sellers: 1, disputes: 1, flagged_orders: 0, held_reviews: 2 };

function signedIn() {
  document.cookie = "tcn_csrf=csrf-token-123; path=/";
  return {
    "GET /api/v1/auth/me": () => json(ADMIN),
    "GET /api/v1/admin/overview": () => json(OVERVIEW),
  };
}

const APPLICANT = {
  user_id: "u9",
  business_name: "Pokhara Lokta Crafts",
  pan_vat_number: "600000901",
  ships_from_district: "Kaski",
  full_name: "Demo Applicant One",
  email: "pending1.seller@example.com",
  phone: null,
  status: "pending",
  registered_at: "2026-12-08T04:00:00Z",
  status_changed_at: "2026-12-08T04:00:00Z",
  listings: 3,
  listings_shown: 3,
};
const SELLERS = {
  items: [APPLICANT],
  total: 1,
  counts: { pending: 1, verified: 15, rejected: 0 },
  next_offset: null,
};

const CASE = {
  id: "o1",
  number: "CM-001042-1",
  placed_at: "2026-12-07T05:00:00Z",
  status: "DISPUTED",
  payment_method: "cod",
  total_paisa: 210000,
  deposit_paisa: 0,
  held_paisa: 0,
  cash_at_door_paisa: 210000,
  seller_name: "Patan Mart",
  buyer_name: "Bina Buyer",
  deliver_to_district: "Lalitpur",
  items: [
    {
      offer_id: "of1",
      product_slug: "kettle",
      name_en: "Electric Kettle",
      name_ne: null,
      variant_attributes: {},
      image: null,
      unit_price_paisa: 200000,
      quantity: 1,
      line_total_paisa: 200000,
    },
  ],
  since: "2026-12-08T06:00:00Z",
  why: "Delivery code locked after too many wrong attempts or re-issues",
  delivery: {
    attempts: 1,
    rider_name: "Demo Rider One",
    failure_reason: null,
    failure_note: null,
    wrong_codes: 5,
    code_resends: 0,
  },
};
const DISPUTE = {
  ...CASE,
  origin: "at_door",
  refund_to_buyer_paisa: 0,
  release_to_seller_paisa: 199500,
  commission_paisa: 10500,
};
const FLAGGED = {
  ...CASE,
  id: "o2",
  number: "CM-001043-1",
  status: "FAILED_DELIVERY",
  payment_method: "esewa",
  held_paisa: 210000,
  cash_at_door_paisa: 0,
  why: "wrong_address: gate locked",
  delivery: { ...CASE.delivery, attempts: 3, failure_reason: "wrong_address", wrong_codes: 0 },
  flags: ["failed_delivery", "out_of_attempts"],
  risk_level: null,
  risk_fallback: false,
  risk_reasons: [],
  close_action: "refund",
};

describe("admin overview", () => {
  it("shows grouped destinations on phones and restores focus on Escape", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(width < 48rem)",
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    try {
      mockApi(signedIn());
      const user = userEvent.setup();
      renderApp("/admin");
      const menu = within(await screen.findByRole("navigation", { name: "Admin panel" }));
      const toggle = menu.getByRole("button", { name: /Admin panel.*Overview/ });
      expect(toggle).toHaveAttribute("aria-expanded", "false");
      expect(menu.queryByRole("link")).toBeNull();
      await user.click(toggle);
      expect(menu.getByRole("link", { name: "Sellers 1 waiting" })).toBeVisible();
      const cash = menu.getByRole("link", { name: "Rider cash" });
      cash.focus();
      await user.keyboard("{Escape}");
      expect(toggle).toHaveFocus();
      expect(toggle).toHaveAttribute("aria-expanded", "false");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("switches reporting periods without filtering account totals", async () => {
    mockApi({
      ...signedIn(),
      "GET /api/v1/admin/activity": () =>
        json({
          users: 97,
          verified_sellers: 4,
          days: Array.from({ length: 30 }, (_, i) => ({
            day: "2026-11-" + String(i + 1).padStart(2, "0"),
            gross_paisa: i === 0 ? 220001 : 0,
            placed: i === 29 ? 1 : 0,
            delivered: i === 0 ? 1 : 0,
          })),
        }),
    });
    renderApp("/admin");
    expect(await screen.findByText("Rs. 2,200.01")).toBeVisible();
    await userEvent.selectOptions(screen.getByLabelText("Reporting period"), "7");
    expect(screen.getByText("Rs. 0")).toBeVisible();
    expect(screen.getByText("97")).toBeVisible();
  });
  it("lists what waits, with counts on the tabs", async () => {
    mockApi(signedIn());

    renderApp("/admin");

    expect(await screen.findByRole("heading", { level: 1, name: "Admin" })).toBeVisible();
    const waiting = await screen.findByRole("region", { name: "Waiting for a decision" });
    expect(within(waiting).getByRole("link", { name: /Orders in dispute\s*1/ })).toHaveAttribute(
      "href",
      "/admin/disputes",
    );
    const links = within(waiting).getAllByRole("link");
    expect(links.slice(0, 3).map((link) => link.getAttribute("href"))).toEqual([
      "/admin/disputes",
      "/admin/reviews",
      "/admin/sellers",
    ]);
    const tabs = screen.getByRole("navigation", { name: "Admin panel" });
    expect(within(tabs).getByRole("link", { name: "Sellers 1 waiting" })).toBeVisible();
  });
});

describe("seller verification", () => {
  it("reviews the applicant and certificate before confirming verification", async () => {
    const { requests } = mockApi({
      ...signedIn(),
      "GET /api/v1/admin/sellers": () => json(SELLERS),
      "POST /api/v1/admin/sellers/u9/verification": () =>
        json({ seller: { ...APPLICANT, status: "verified" }, changed: true, listings_hidden: 0 }),
    });
    const user = userEvent.setup();

    renderApp("/admin/sellers");
    await user.click(await screen.findByRole("button", { name: /^Pokhara Lokta Crafts/ }));
    expect(await screen.findByRole("heading", { name: "Pokhara Lokta Crafts" })).toBeVisible();
    expect(screen.getByText("600000901")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Verify Pokhara Lokta Crafts" }));

    expect(screen.getByText("Verify Pokhara Lokta Crafts without a certificate?")).toHaveAttribute(
      "role",
      "status",
    );
    expect(requests.some((r) => r.method === "POST")).toBe(false);
    await user.click(screen.getByRole("button", { name: "Confirm verification" }));
    expect(
      await screen.findByText("Pokhara Lokta Crafts is verified. They can list products now."),
    ).toHaveAttribute("role", "status");
    const post = requests.find((r) => r.method === "POST")!;
    expect(await post.json()).toEqual({ decision: "verified" });
  });

  it("asks for a reason before rejecting and warns about hidden listings", async () => {
    const { requests } = mockApi({
      ...signedIn(),
      "GET /api/v1/admin/sellers": () => json(SELLERS),
      "POST /api/v1/admin/sellers/u9/verification": () =>
        json({ seller: { ...APPLICANT, status: "rejected" }, changed: true, listings_hidden: 3 }),
    });
    const user = userEvent.setup();

    renderApp("/admin/sellers");
    await user.click(await screen.findByRole("button", { name: /^Pokhara Lokta Crafts/ }));
    await user.click(await screen.findByRole("button", { name: "Reject Pokhara Lokta Crafts" }));
    expect(screen.getByText(/Their 3 listings will be hidden from buyers/)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Reject seller" }));
    const reason = screen.getByLabelText("Why are you rejecting this seller?");
    expect(reason).toHaveAttribute("aria-invalid", "true");
    expect(requests.some((r) => r.method === "POST")).toBe(false);

    await user.type(reason, "PAN does not match");
    await user.click(screen.getByRole("button", { name: "Reject seller" }));

    expect(
      await screen.findByText(
        "Pokhara Lokta Crafts is rejected. 3 listings were hidden from buyers.",
      ),
    ).toBeVisible();
    const post = requests.find((r) => r.method === "POST")!;
    expect(await post.json()).toEqual({ decision: "rejected", reason: "PAN does not match" });
  });
});

describe("disputes", () => {
  it("releases a cash-on-delivery order only once the cash is confirmed", async () => {
    const { requests } = mockApi({
      ...signedIn(),
      "GET /api/v1/admin/disputes": () => json({ items: [DISPUTE], total: 1, next_offset: null }),
      "POST /api/v1/admin/disputes/o1/resolve": () =>
        json({
          order_id: "o1",
          number: "CM-001042-1",
          status: "COMPLETED",
          action: "dispute_released",
        }),
    });
    const user = userEvent.setup();

    renderApp("/admin/disputes");
    expect(
      await screen.findByText("Delivery code locked at the door after too many wrong tries"),
    ).toBeVisible();
    expect(screen.getByText(/5 wrong codes/)).toBeVisible();
    await user.click(screen.getByRole("radio", { name: /Release Rs\.? ?1,995 to the seller/ }));
    await user.type(screen.getByLabelText("Reason for your decision"), "Buyer confirmed by phone");
    await user.click(screen.getByRole("button", { name: /Release Rs\.? ?1,995/ }));
    expect(
      screen.getByText(
        "Tick that the rider has the cash before releasing a cash-on-delivery order.",
      ),
    ).toBeVisible();
    expect(requests.some((r) => r.method === "POST")).toBe(false);

    await user.click(screen.getByRole("checkbox", { name: /The rider collected Rs\.? ?2,100/ }));
    await user.click(screen.getByRole("button", { name: /Release Rs\.? ?1,995/ }));

    expect(
      await screen.findByText(/Order CM-001042-1: Rs\.? ?1,995 released to the seller\./),
    ).toBeVisible();
    const post = requests.find((r) => r.method === "POST")!;
    expect(post.headers.get("Idempotency-Key")).toMatch(/^[0-9a-f-]{36}$/);
    expect(await post.json()).toEqual({
      outcome: "release",
      reason: "Buyer confirmed by phone",
      cash_collected: true,
    });
  });

  it("explains when someone else already decided", async () => {
    mockApi({
      ...signedIn(),
      "GET /api/v1/admin/disputes": () =>
        json({
          items: [{ ...DISPUTE, payment_method: "esewa", cash_at_door_paisa: 0 }],
          total: 1,
          next_offset: null,
        }),
      "POST /api/v1/admin/disputes/o1/resolve": () => problem(409, "not_disputed"),
    });
    const user = userEvent.setup();

    renderApp("/admin/disputes");
    await user.click(await screen.findByRole("radio", { name: /Refund the buyer/ }));
    await user.type(screen.getByLabelText("Reason for your decision"), "Parcel never arrived");
    await user.click(screen.getByRole("button", { name: /^Refund / }));

    expect(
      await screen.findByText("Someone already decided this dispute. The list has been refreshed."),
    ).toBeVisible();
  });
});

describe("orders to review", () => {
  it("closes a failed delivery with a refund", async () => {
    const { requests } = mockApi({
      ...signedIn(),
      "GET /api/v1/admin/flagged-orders": () =>
        json({ items: [FLAGGED], total: 1, next_offset: null }),
      "POST /api/v1/admin/flagged-orders/o2/close": () =>
        json({
          order_id: "o2",
          number: "CM-001043-1",
          status: "REFUNDED",
          action: "order_refunded",
        }),
    });
    const user = userEvent.setup();

    renderApp("/admin/flagged");
    expect(await screen.findByText("No delivery attempts left")).toBeVisible();
    expect(screen.getByText(/Wrong or unclear address/)).toBeVisible();
    expect(screen.queryByText(/Risk check found/)).not.toBeInTheDocument();
    expect(screen.getByText("gate locked")).toBeVisible();
    await user.click(screen.getByRole("button", { name: /Close and refund/ }));
    await user.type(screen.getByLabelText("Reason for closing"), "Buyer unreachable");
    await user.click(screen.getByRole("button", { name: /Refund Rs\.? ?2,100 and close/ }));

    await waitFor(() =>
      expect(
        screen.getByText(/Order CM-001043-1 closed: Rs\.? ?2,100 refunded to the buyer\./),
      ).toBeVisible(),
    );
    const post = requests.find((r) => r.method === "POST")!;
    expect(await post.json()).toEqual({ reason: "Buyer unreachable" });
  });
});

describe("high-risk orders on their way", () => {
  it("shows what the risk check found", async () => {
    mockApi({
      ...signedIn(),
      "GET /api/v1/admin/flagged-orders": () =>
        json({
          items: [
            {
              ...FLAGGED,
              status: "COD_PENDING",
              payment_method: "cod",
              flags: ["high_cod_risk"],
              risk_level: "high",
              risk_reasons: ["previous_failed_deliveries", "guest_checkout"],
              close_action: null,
            },
          ],
          total: 1,
          next_offset: null,
        }),
    });

    renderApp("/admin/flagged");
    expect(await screen.findByText("High cash-on-delivery risk")).toBeVisible();
    expect(
      screen.getByText("Earlier deliveries were refused or failed · Checking out as a guest"),
    ).toBeVisible();
    expect(screen.getByText(/Nothing to do yet/)).toBeVisible();
  });
});

const HELD = {
  id: "r1",
  product_slug: "kettle",
  product_name: "Electric Kettle",
  author_name: "Ram K.",
  rating: 5,
  title: null,
  body: "Best product ever!!! Best seller on Cartmandu, highly recommended to all!",
  fraud_score: 0.97,
  flags: ["new_account", "duplicate_text"],
  created_at: "2026-12-08T04:00:00Z",
  edited_at: null,
};

describe("held reviews", () => {
  it("shows why a review was held and publishes it", async () => {
    const { requests } = mockApi({
      ...signedIn(),
      "GET /api/v1/admin/reviews": () => json({ items: [HELD], total: 1, next_offset: null }),
      "POST /api/v1/admin/reviews/r1/decision": () => json({ id: "r1", status: "published" }),
    });
    const user = userEvent.setup();

    renderApp("/admin/reviews");
    expect(await screen.findByRole("heading", { level: 1, name: "Held reviews" })).toBeVisible();
    expect(await screen.findByText("Account made shortly before the review")).toBeVisible();
    expect(screen.getByText("Very like another review of this seller's products")).toBeVisible();
    expect(screen.getByRole("link", { name: "Electric Kettle" })).toHaveAttribute(
      "href",
      "/products/kettle",
    );
    const tabs = screen.getByRole("navigation", { name: "Admin panel" });
    expect(within(tabs).getByRole("link", { name: "Reviews 2 waiting" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Publish" }));

    expect(await screen.findByText("Published the review of Electric Kettle.")).toBeVisible();
    const post = requests.find((r) => r.method === "POST")!;
    expect(await post.json()).toEqual({ decision: "publish", reason: null });
  });

  it("asks for a reason before removing", async () => {
    const { requests } = mockApi({
      ...signedIn(),
      "GET /api/v1/admin/reviews": () => json({ items: [HELD], total: 1, next_offset: null }),
      "POST /api/v1/admin/reviews/r1/decision": () => json({ id: "r1", status: "hidden" }),
    });
    const user = userEvent.setup();

    renderApp("/admin/reviews");
    await user.click(await screen.findByRole("button", { name: "Remove" }));
    await user.click(screen.getByRole("button", { name: "Remove review" }));
    expect(requests.some((r) => r.method === "POST")).toBe(false);
    await user.type(screen.getByLabelText("Why remove it?"), "Same words as five others");
    await user.click(screen.getByRole("button", { name: "Remove review" }));

    expect(await screen.findByText("Removed the review of Electric Kettle.")).toBeVisible();
    const post = requests.find((r) => r.method === "POST")!;
    expect(await post.json()).toEqual({ decision: "remove", reason: "Same words as five others" });
  });

  it("says when nothing is waiting", async () => {
    mockApi({
      ...signedIn(),
      "GET /api/v1/admin/reviews": () => json({ items: [], total: 0, next_offset: null }),
    });
    renderApp("/admin/reviews");
    expect(await screen.findByText("No reviews are waiting.")).toBeVisible();
  });
});

describe("audit log", () => {
  it("shows who decided what and why, and filters by type", async () => {
    const { requests } = mockApi({
      ...signedIn(),
      "GET /api/v1/admin/audit-log": () =>
        json({
          items: [
            {
              id: "e1",
              at: "2026-12-08T06:30:00Z",
              actor_name: "Asha Admin",
              action: "seller_rejected",
              entity_type: "seller",
              entity_id: "u9",
              label: "Pokhara Lokta Crafts",
              details: {
                from: "pending",
                to: "rejected",
                reason: "PAN mismatch",
                listings_hidden: 3,
              },
            },
          ],
          total: 1,
          next_offset: null,
        }),
    });
    const user = userEvent.setup();

    renderApp("/admin/audit");
    expect(await screen.findByText("Rejected seller Pokhara Lokta Crafts")).toBeVisible();
    expect(screen.getByText("PAN mismatch")).toBeVisible();
    expect(screen.getByText("3 listings hidden")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Sellers" }));

    await waitFor(() =>
      expect(
        requests.some((r) => new URL(r.url).searchParams.get("entity_type") === "seller"),
      ).toBe(true),
    );
  });
});

const MODELS = {
  available: true,
  models: [
    {
      name: "forecast",
      version: "1.0.0",
      trained_at: "2026-12-09T16:07:16+00:00",
      run_id: "forecast-1.0.0-c6480c80",
      label: "synthetic data: shows the method works, not real-world accuracy",
      test: { mae: 1.49, rmse: 3.338, bias: -0.095 },
      baseline_test: { mae: 1.917, rmse: 4.402 },
    },
    {
      name: "review_fraud",
      version: "1.0.0",
      trained_at: "2026-12-09T15:27:26+00:00",
      run_id: "review_fraud-1.0.0-9aa7ac69",
      label: "synthetic data: shows the method works, not real-world accuracy",
      test: { precision: 0.982, recall: 0.762, f1: 0.858, pr_auc: 0.95 },
      baseline_test: { precision: 0.961, recall: 0.685, f1: 0.8, pr_auc: 0.844 },
    },
  ],
};

describe("model metrics", () => {
  it("shows each model against its baseline", async () => {
    mockApi({ ...signedIn(), "GET /api/v1/admin/models": () => json(MODELS) });

    renderApp("/admin/models");

    const fraud = await screen.findByRole("table", {
      name: "Test metrics of the Fake-review detector and its baseline",
    });
    expect(within(fraud).getByRole("columnheader", { name: "Text only" })).toBeVisible();
    const f1 = within(fraud).getByRole("row", { name: /F1/ });
    expect(f1).toHaveTextContent("0.858 better than the baseline0.8");
    const forecast = screen.getByRole("table", {
      name: "Test metrics of the Demand forecaster and its baseline",
    });
    const mae = within(forecast).getByRole("row", { name: /Mean absolute error/ });
    expect(mae).toHaveTextContent("(lower is better)1.49 better than the baseline1.917");
    expect(within(forecast).queryByText(/bias/i)).toBeNull(); // only the metrics it is judged by
    // Cards follow the order of the four models, not the order the service sent them in.
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(["Fake-review detector", "Demand forecaster"]);
    expect(screen.getAllByText(/Synthetic data: shows the method works/)).toHaveLength(2);
  });

  it("says when the ML service cannot be reached", async () => {
    mockApi({
      ...signedIn(),
      "GET /api/v1/admin/models": () => json({ available: false, models: [] }),
    });
    renderApp("/admin/models");
    expect(await screen.findByText(/ML service could not be reached/)).toBeVisible();
  });
});

const RETURN_CASE = {
  ...CASE,
  status: "RETURN_REQUESTED",
  cash_at_door_paisa: 0,
  why: "damaged",
  issue: {
    kind: "return",
    reason: "wrong_item",
    details: "Sent a blue one",
    created_at: "2026-12-09T05:00:00Z",
  },
  refund_to_buyer_paisa: 210000,
};

describe("returns", () => {
  it("decides a return the seller left waiting", async () => {
    const { requests } = mockApi({
      ...signedIn(),
      "GET /api/v1/admin/returns": () =>
        json({ items: [RETURN_CASE], total: 1, next_offset: null }),
      "POST /api/v1/admin/returns/o1/decide": () =>
        json({
          order_id: "o1",
          number: "CM-001042-1",
          status: "REFUNDED",
          action: "return_refunded",
        }),
    });
    const user = userEvent.setup();

    renderApp("/admin/returns");
    expect(await screen.findByText("Sent a blue one")).toBeVisible();
    await user.click(screen.getByRole("radio", { name: /Refund Rs\. 2,100 to the buyer/ }));
    await user.click(screen.getByRole("button", { name: "Save decision" }));

    expect(await screen.findByText(/CM-001042-1: Rs\. 2,100 refunded/)).toBeVisible();
    const post = requests.find((r) => r.url.endsWith("/decide"))!;
    expect(await post.json()).toEqual({ outcome: "refund", reason: null });
  });

  it("needs a reason to reject", async () => {
    const { requests } = mockApi({
      ...signedIn(),
      "GET /api/v1/admin/returns": () =>
        json({ items: [RETURN_CASE], total: 1, next_offset: null }),
    });
    const user = userEvent.setup();

    renderApp("/admin/returns");
    await user.click(await screen.findByRole("radio", { name: "Reject the return" }));
    await user.click(screen.getByRole("button", { name: "Save decision" }));

    expect(requests.some((r) => r.url.endsWith("/decide"))).toBe(false);
  });

  it("shows how many returns wait on the overview", async () => {
    mockApi({
      ...signedIn(),
      "GET /api/v1/admin/overview": () => json({ ...OVERVIEW, returns_waiting: 3 }),
    });

    renderApp("/admin");
    const card = await screen.findByRole("link", { name: /Returns waiting/ });
    expect(card).toHaveTextContent("3");
  });

  it("counts reported chat messages with the other decisions", async () => {
    mockApi({
      ...signedIn(),
      "GET /api/v1/admin/overview": () => json({ ...OVERVIEW, chat_reports: 2 }),
    });

    renderApp("/admin");
    const waiting = await screen.findByRole("region", { name: "Waiting for a decision" });
    expect(
      await within(waiting).findByRole("link", { name: /Reported chat messages\s*2/ }),
    ).toHaveAttribute("href", "/admin/chat-reports");
    const tabs = screen.getByRole("navigation", { name: "Admin panel" });
    expect(within(tabs).getByRole("link", { name: "Chat reports 2 waiting" })).toBeVisible();
  });
});

describe("admin orders and cases", () => {
  const PAGE = { total: 1, next_offset: null };

  it("finds an order and shows who to call", async () => {
    const { requests } = mockApi({
      ...signedIn(),
      "GET /api/v1/admin/orders": () =>
        json({
          ...PAGE,
          items: [{ ...CASE, status: "DELIVERED_AWAITING_OTP", buyer_phone: "9800000033" }],
        }),
    });
    const user = userEvent.setup();
    renderApp("/admin/orders");

    await user.type(
      await screen.findByRole("searchbox", { name: /Order number/ }),
      "CM-001042{Enter}",
    );

    await waitFor(() =>
      expect(requests.some((r) => r.url.includes("/admin/orders?q=CM-001042"))).toBe(true),
    );
    expect(await screen.findByRole("link", { name: "9800000033" })).toHaveAttribute(
      "href",
      "tel:9800000033",
    );
    expect(screen.queryByText(/at your door/)).toBeNull();
    expect(screen.getAllByText(/Rider arrived · waiting for the code/)).toHaveLength(2);
  });

  it("keeps several orders short until one is opened", async () => {
    mockApi({
      ...signedIn(),
      "GET /api/v1/admin/orders": () =>
        json({
          total: 2,
          next_offset: null,
          items: [
            { ...CASE, status: "SHIPPED" },
            { ...CASE, id: "o9", number: "CM-001044-1" },
          ],
        }),
    });
    const user = userEvent.setup();
    renderApp("/admin/orders");

    const row = (await screen.findByRole("heading", { name: "Order CM-001042-1" })).closest("li")!;
    const details = row.querySelector("details")!;
    expect(details.open).toBe(false);
    await user.click(within(row).getByRole("heading", { name: "Order CM-001042-1" }));
    expect(details.open).toBe(true);
    expect(within(row).getByText("Cash to collect at the door:")).toBeInTheDocument();
  });

  it("shows the buyer's words and says no money moves when the seller was already paid", async () => {
    mockApi({
      ...signedIn(),
      "GET /api/v1/admin/disputes": () =>
        json({
          ...PAGE,
          items: [
            {
              ...DISPUTE,
              origin: "after_completion",
              why: "missing_items",
              cash_at_door_paisa: 0,
              refund_to_buyer_paisa: 210000,
              release_to_seller_paisa: 0,
              commission_paisa: 0,
              issue: {
                kind: "problem",
                reason: "missing_items",
                details: "No charger in the box",
                created_at: "2026-12-08T06:00:00Z",
              },
            },
          ],
        }),
    });
    renderApp("/admin/disputes");

    expect(await screen.findByText("No charger in the box")).toBeVisible();
    expect(screen.getByRole("radio", { name: /Close without a refund/ })).toBeVisible();
    expect(screen.getByText(/Patan Mart was already paid and keeps the money/)).toBeVisible();
    expect(screen.getByText("Nothing is held: the seller was already paid.")).toBeVisible();
    expect(screen.queryByText(/Rs\. 0/)).toBeNull();
    expect(screen.queryByText("missing_items")).toBeNull();
  });
});
