import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import i18n from "../i18n";
import { json, mockApi, problem } from "./mockApi";
import { renderApp } from "./renderApp";

/** Returns and reports with photos, the seller's answer and its last day (ADR 0042): the buyer,
 * the seller and Cartmandu each read the same case. */

afterEach(async () => {
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
  vi.restoreAllMocks();
  await i18n.changeLanguage("en");
});

type Routes = NonNullable<Parameters<typeof mockApi>[0]>;

const PHOTO = {
  url: "/api/v1/media/evidence/m1/1200.webp?until=1&sig=a",
  thumb: "/api/v1/media/evidence/m1/640.webp?until=1&sig=b",
};
const SELLER_PHOTO = {
  url: "/api/v1/media/evidence/m2/1200.webp?until=1&sig=c",
  thumb: "/api/v1/media/evidence/m2/640.webp?until=1&sig=d",
};
const ISSUE = {
  kind: "return",
  reason: "damaged",
  details: "Cracked lid",
  created_at: "2026-12-23T05:00:00Z",
  photos: [PHOTO],
  accepted_at: null,
  accept_note: "",
  answer: null,
  answer_by: "2026-12-26",
  late: false,
};
const ACCEPTED = {
  ...ISSUE,
  accepted_at: "2026-12-24T05:00:00Z",
  accept_note: "A rider collects it on Friday morning.",
  answer_by: "2026-12-31",
};
const ANSWER = {
  text: "The lid was whole when we packed it.",
  photos: [SELLER_PHOTO],
  at: "2026-12-24T09:00:00Z",
};
const UPLOADED = { id: "m9", ...PHOTO, width: 1200, height: 900 };
const lidPhoto = () => new File([new Uint8Array([1, 2, 3])], "lid.jpg", { type: "image/jpeg" });

function as(role: "buyer" | "seller" | "admin", routes: Routes) {
  document.cookie = "tcn_csrf=csrf-token-123; path=/";
  const business = { business_name: "Patan Mart", verification_status: "verified" };
  return mockApi({
    "GET /api/v1/auth/me": () =>
      json({
        id: "u1",
        email: `${role}@example.com`,
        full_name: "Sita Rai",
        role,
        is_guest: false,
        seller_profile: role === "seller" ? business : null,
      }),
    ...routes,
  });
}

describe("the buyer's side of a return", () => {
  const event = (status: string, by = "system") => ({
    status,
    at: "2026-12-23T05:00:00Z",
    by,
    reason: null,
  });
  const DELIVERED = {
    id: "ord1",
    number: "CM-001001-1",
    placed_at: "2026-12-20T14:30:00Z",
    status: "COMPLETED",
    payment_method: "esewa",
    total_paisa: 200000,
    seller_name: "Patan Mart",
    seller_id: "s1",
    item_count: 1,
    items: [
      {
        id: "oi1",
        product_slug: "kettle",
        name_en: "Electric Kettle",
        name_ne: null,
        image: null,
        variant_attributes: {},
        unit_price_paisa: 200000,
        quantity: 1,
        line_total_paisa: 200000,
      },
    ],
    subtotal_paisa: 200000,
    delivery_fee_paisa: 0,
    discount_paisa: 0,
    deposit_paisa: 0,
    ships_from_district: "Kathmandu",
    earliest_date: "2026-12-21",
    latest_date: "2026-12-22",
    address: {
      recipient_name: "Sita Rai",
      phone: "9800000001",
      province: "Bagmati",
      district: "Lalitpur",
      municipality: "Lalitpur Metropolitan City",
      ward: 3,
      tole: "Pulchowk",
      landmark: null,
      lat: null,
      lng: null,
      quality_flags: [],
    },
    events: [event("PLACED", "buyer"), event("SHIPPED", "seller"), event("COMPLETED", "rider")],
    can_cancel: false,
    can_return: true,
    can_report: true,
    return_until: "2026-12-29T10:00:00Z",
    issues: [],
  };
  const asked = (issue: object, ...later: object[]) => ({
    ...DELIVERED,
    status: "RETURN_REQUESTED",
    can_return: false,
    can_report: false,
    return_until: null,
    events: [...DELIVERED.events, event("RETURN_REQUESTED", "buyer"), ...later],
    issues: [issue],
  });

  async function look(order: object) {
    as("buyer", { "GET /api/v1/orders/ord1": () => json(order) });
    renderApp("/orders/ord1");
    return within(await screen.findByRole("region", { name: "After delivery" }));
  }

  it("sends photos of the problem with the request", async () => {
    const { requests } = as("buyer", {
      "GET /api/v1/orders/ord1": () => json(DELIVERED),
      "POST /api/v1/orders/ord1/photos": () => json(UPLOADED, 201),
      "POST /api/v1/orders/ord1/return": () => json(asked(ISSUE)),
    });
    const user = userEvent.setup();

    renderApp("/orders/ord1");
    await user.click(await screen.findByRole("button", { name: "Return this order" }));
    await user.click(screen.getByRole("radio", { name: "It arrived damaged" }));
    expect(screen.getByText(/Only the seller and Cartmandu see them/)).toBeVisible();
    await user.upload(screen.getByLabelText("Add photos"), lidPhoto());
    expect(await screen.findByRole("img", { name: "Photo 1" })).toHaveAttribute("src", PHOTO.thumb);
    // Which photo comes first says nothing here, so nothing is said about it.
    expect(screen.queryByText("Main photo")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Request return" }));

    expect(await screen.findByText(/Return requested\./)).toBeVisible();
    const post = requests.find((r) => r.url.endsWith("/return"))!;
    expect(await post.json()).toEqual({ reason: "damaged", details: "", photo_ids: ["m9"] });
    const upload = requests.find((r) => r.url.endsWith("/orders/ord1/photos"))!;
    expect(upload.headers.get("Content-Type")).toBe("image/jpeg");
  });

  it("waits for a photo that is on its way before the request can be sent", async () => {
    let arrive: () => void = () => undefined;
    as("buyer", {
      "GET /api/v1/orders/ord1": () => json(DELIVERED),
      "POST /api/v1/orders/ord1/photos": () =>
        new Promise((done) => (arrive = () => done(json(UPLOADED, 201)))),
    });
    const user = userEvent.setup();

    renderApp("/orders/ord1");
    await user.click(await screen.findByRole("button", { name: "Return this order" }));
    await user.click(screen.getByRole("radio", { name: "It arrived damaged" }));
    await user.upload(screen.getByLabelText("Add photos"), lidPhoto());

    expect(await screen.findByText("Uploading…")).toBeVisible();
    expect(screen.getByRole("button", { name: "Request return" })).toBeDisabled();
    await waitFor(() => {
      arrive();
      expect(screen.getByRole("img", { name: "Photo 1" })).toBeVisible();
    });
    expect(screen.getByRole("button", { name: "Request return" })).toBeEnabled();
  });

  it("says why a photo cannot be added any more", async () => {
    as("buyer", {
      "GET /api/v1/orders/ord1": () => json(DELIVERED),
      "POST /api/v1/orders/ord1/photos": () => problem(409, "no_photos_needed"),
    });
    const user = userEvent.setup();

    renderApp("/orders/ord1");
    await user.click(await screen.findByRole("button", { name: "Report a problem" }));
    await user.upload(screen.getByLabelText("Add photos"), lidPhoto());

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Photos can no longer be added to this order.",
    );
  });

  it("shows what was sent and by when the seller answers", async () => {
    const box = await look(asked(ISSUE));

    expect(box.getByRole("status")).toHaveTextContent(
      /Return requested\. The seller answers by Sat,? 26 Dec/,
    );
    expect(box.getByText("Cracked lid")).toBeVisible();
    const photo = box.getByRole("img", { name: "Buyer's photo 1" });
    expect(photo).toHaveAttribute("src", PHOTO.thumb);
    expect(photo.closest("a")).toHaveAttribute("href", PHOTO.url);
  });

  it("says how the item goes back once the seller takes it", async () => {
    const box = await look(asked(ACCEPTED));

    expect(box.getByRole("status")).toHaveTextContent(
      /The seller takes it back\. You get your money once they have it, by Thu,? 31 Dec/,
    );
    expect(box.getByText("Return accepted")).toBeVisible();
    expect(box.getByText("A rider collects it on Friday morning.")).toBeVisible();
  });

  it.each<[string, object, RegExp]>([
    ["answer", { ...ISSUE, late: true }, /The seller did not answer by Sat,? 26 Dec/],
    ["finish", { ...ACCEPTED, late: true }, /The seller did not finish the return by Thu,? 31 Dec/],
  ])(
    "tells the buyer that Cartmandu steps in when the seller did not %s",
    async (_, issue, text) => {
      const box = await look(asked(issue));

      expect(box.getByRole("status")).toHaveTextContent(text);
      expect(box.getByRole("status")).toHaveTextContent(/Cartmandu decides now/);
    },
  );

  it("shows the seller's side while Cartmandu decides", async () => {
    const dispute = { ...ISSUE, answer: ANSWER, answer_by: null };
    const box = await look({
      ...asked(dispute, { ...event("DISPUTED", "seller"), reason: "Lid was whole" }),
      status: "DISPUTED",
    });

    expect(box.getByRole("status")).toHaveTextContent("The seller asked Cartmandu to decide");
    expect(box.getByText("The seller's side")).toBeVisible();
    expect(box.getByText("The lid was whole when we packed it.")).toBeVisible();
    expect(box.getByRole("img", { name: "Seller's photo 1" }).closest("a")).toHaveAttribute(
      "href",
      SELLER_PHOTO.url,
    );
  });
});

const RETURN = {
  id: "r1",
  number: "CM-001050-1",
  placed_at: "2026-12-20T05:00:00Z",
  status: "RETURN_REQUESTED",
  payment_method: "cod",
  total_paisa: 210000,
  deliver_to_district: "Lalitpur",
  items: [],
  can_ship: false,
  delivery_attempts: 1,
  requested_at: "2026-12-23T05:00:00Z",
  issue: ISSUE,
};
const page = (...items: object[]) => ({ items, total: items.length, next_offset: null });

describe("the seller's side of a return", () => {
  function open(routes: Routes) {
    const out = as("seller", {
      "GET /api/v1/seller/dashboard": () => problem(500, "internal_error"),
      "GET /api/v1/seller/returns": () => json(page()),
      "GET /api/v1/seller/disputes": () => json(page()),
      ...routes,
    });
    renderApp("/seller/returns");
    return out;
  }

  it("shows the buyer's photos and the last day to answer", async () => {
    open({ "GET /api/v1/seller/returns": () => json(page(RETURN)) });

    const photo = await screen.findByRole("img", { name: "Buyer's photo 1" });
    expect(photo.closest("a")).toHaveAttribute("href", PHOTO.url);
    expect(
      screen.getByText(/^Answer by Sat,? 26 Dec\. After that Cartmandu decides\.$/),
    ).toBeVisible();
  });

  it("takes an item back and says how, before the money goes back", async () => {
    let item: object = RETURN;
    const { requests } = open({
      "GET /api/v1/seller/returns": () => json(page(item)),
      "POST /api/v1/seller/returns/r1/decision": () => {
        item = { ...RETURN, issue: ACCEPTED };
        return json(item);
      },
    });
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Accept the return" }));
    await user.click(screen.getByRole("button", { name: "Accept" }));
    expect(requests.some((r) => r.url.endsWith("/decision"))).toBe(false);
    await user.type(
      screen.getByLabelText("How does the item come back to you?"),
      "A rider collects it on Friday morning.",
    );
    await user.click(screen.getByRole("button", { name: "Accept" }));

    expect(await screen.findByText("Return accepted")).toBeVisible();
    const post = requests.find((r) => r.url.endsWith("/decision"))!;
    expect(await post.json()).toEqual({
      decision: "accept",
      note: "A rider collects it on Friday morning.",
    });
    expect(screen.getByText(/^Get the item back and refund by Thu,? 31 Dec\./)).toBeVisible();
    // Accepted is accepted: what is left is the refund, or Cartmandu.
    expect(screen.getByRole("button", { name: "Item received, refund" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Send to Cartmandu" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Reject" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Accept the return" })).not.toBeInTheDocument();
  });

  it.each([
    ["Item received, refund", "Yes, refund", ACCEPTED, "Refunded: Rs. 2,100 goes back"],
    ["Reject", "Reject return", ISSUE, "Return rejected. The buyer can read your reason."],
    ["Send to Cartmandu", "Send to Cartmandu", ISSUE, "Sent to Cartmandu."],
  ])("says what was decided when the case leaves the list (%s)", async (step, yes, issue, text) => {
    let items: object[] = [{ ...RETURN, total_paisa: 210000, issue }];
    open({
      "GET /api/v1/seller/returns": () => json(page(...items)),
      "POST /api/v1/seller/returns/r1/decision": () => {
        items = [];
        return json(RETURN);
      },
    });
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: step }));
    const reason = screen.queryByLabelText("Reason (the buyer sees this)");
    if (reason) await user.type(reason, "Lid was whole");
    await user.click(screen.getByRole("button", { name: yes }));

    expect(await screen.findByText("No return requests right now.")).toBeVisible();
    const said = screen.getByText((words) => words.includes(text));
    expect(said).toHaveAttribute("role", "status");
    expect(said).toHaveTextContent(RETURN.number);
    // It stands above a list that can be long: the page goes to it.
    expect(said).toHaveFocus();
  });

  it("says when the last day is over, and still lets the seller answer", async () => {
    const late = { ...RETURN, issue: { ...ISSUE, late: true } };
    open({ "GET /api/v1/seller/returns": () => json(page(late)) });

    expect(
      await screen.findByText(/^Your last day was Sat,? 26 Dec\. Cartmandu can decide any time\.$/),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Accept the return" })).toBeVisible();
  });

  it("tells its side of a dispute once, with photos", async () => {
    let issue: object = { ...ISSUE, answer_by: null };
    const { requests } = open({
      "GET /api/v1/seller/disputes": () => json(page({ ...RETURN, status: "DISPUTED", issue })),
      "POST /api/v1/seller/orders/r1/photos": () => json({ ...UPLOADED, id: "m2" }, 201),
      "POST /api/v1/seller/disputes/r1/answer": () => {
        issue = { ...issue, answer: ANSWER };
        return json({ ...RETURN, status: "DISPUTED", issue });
      },
    });
    const user = userEvent.setup();

    const section = within(await screen.findByRole("region", { name: "Cartmandu is deciding" }));
    await user.click(section.getByRole("button", { name: "Tell your side" }));
    await user.type(section.getByLabelText("What happened, from your side?"), "Whole");
    await user.click(section.getByRole("button", { name: "Send to Cartmandu" }));
    expect(section.getByRole("alert")).toHaveTextContent("Write at least 10 letters.");
    await user.type(
      section.getByLabelText("What happened, from your side?"),
      " when we packed the kettle.",
    );
    await user.upload(section.getByLabelText("Add photos"), lidPhoto());
    await section.findByRole("img", { name: "Photo 1" });
    await user.click(section.getByRole("button", { name: "Send to Cartmandu" }));

    expect(await section.findByText("Your side")).toBeVisible();
    expect(section.getByText("The lid was whole when we packed it.")).toBeVisible();
    expect(section.queryByRole("button")).not.toBeInTheDocument();
    const post = requests.find((r) => r.url.endsWith("/answer"))!;
    expect(await post.json()).toEqual({
      text: "Whole when we packed the kettle.",
      photo_ids: ["m2"],
    });
  });

  it.each([
    ["illegal_transition", "This order was already decided. Reload the page to see the result."],
    ["return_accepted", /^You already accepted this return\./],
  ])("says what happened when somebody was faster (%s)", async (code, text) => {
    open({
      "GET /api/v1/seller/returns": () => json(page(RETURN)),
      "POST /api/v1/seller/returns/r1/decision": () => problem(409, code),
    });
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Reject" }));
    await user.type(screen.getByLabelText("Reason (the buyer sees this)"), "Lid was whole");
    await user.click(screen.getByRole("button", { name: "Reject return" }));

    expect(await screen.findByText(text)).toBeVisible();
  });

  it("asks for no side when the delivery code locked and nobody complained", async () => {
    open({
      "GET /api/v1/seller/disputes": () =>
        json(page({ ...RETURN, status: "DISPUTED", issue: null })),
    });

    const section = await screen.findByRole("region", { name: "Cartmandu is deciding" });
    expect(within(section).queryByRole("button")).not.toBeInTheDocument();
  });

  it("reads right in Nepali", async () => {
    await i18n.changeLanguage("ne");
    open({ "GET /api/v1/seller/returns": () => json(page(RETURN)) });

    expect(await screen.findByRole("button", { name: "फिर्ता लिनुहोस्" })).toBeVisible();
    expect(screen.getByText(/डिसेम्बर २६, शनि सम्म जवाफ दिनुहोस्/)).toBeVisible();
  });
});

describe("Cartmandu's side of a case", () => {
  const CASE = {
    id: "o1",
    number: "CM-001042-1",
    placed_at: "2026-12-20T05:00:00Z",
    status: "RETURN_REQUESTED",
    payment_method: "esewa",
    total_paisa: 210000,
    held_paisa: 0,
    cash_at_door_paisa: 0,
    seller_name: "Patan Mart",
    buyer_name: "Sita Rai",
    deliver_to_district: "Lalitpur",
    items: [],
    since: "2026-12-23T06:00:00Z",
    why: "damaged",
    delivery: null,
    refund_to_buyer_paisa: 210000,
  };

  function open(path: string, item: object) {
    as("admin", {
      "GET /api/v1/admin/overview": () =>
        json({ pending_sellers: 0, disputes: 0, flagged_orders: 0, held_reviews: 0 }),
      [`GET /api/v1${path}`]: () => json(page(item)),
    });
    renderApp(path);
  }

  it("waits for the seller until the last day", async () => {
    open("/admin/returns", { ...CASE, issue: ISSUE });

    expect(
      await screen.findByText(/^The seller has until Sat,? 26 Dec to answer\.$/),
    ).toBeVisible();
    expect(screen.getByRole("img", { name: "Buyer's photo 1" })).toBeVisible();
  });

  it.each([
    ["answer", ISSUE, /^Late: the seller had until Sat,? 26 Dec to answer\.$/],
    ["finish", ACCEPTED, /^Late: the seller had until Thu,? 31 Dec to finish the return\.$/],
  ])("marks a return the seller did not %s in time", async (_, issue, text) => {
    open("/admin/returns", { ...CASE, issue: { ...issue, late: true } });

    expect(await screen.findByText(text)).toBeVisible();
  });

  it("reads both sides of a dispute", async () => {
    open("/admin/disputes", {
      ...CASE,
      status: "DISPUTED",
      origin: "return_contested",
      release_to_seller_paisa: 0,
      commission_paisa: 0,
      issue: { ...ISSUE, answer: ANSWER, answer_by: null },
    });

    expect(await screen.findByText("Cracked lid")).toBeVisible();
    expect(screen.getByText("The seller's side")).toBeVisible();
    expect(screen.getByText("The lid was whole when we packed it.")).toBeVisible();
    expect(screen.getByRole("img", { name: "Seller's photo 1" })).toBeVisible();
  });
});

describe("the update about an accepted return", () => {
  it("says that the order page has the next step", async () => {
    as("buyer", {
      "GET /api/v1/notifications": () =>
        json({
          items: [
            {
              id: "n1",
              kind: "buyer.return_accepted",
              audience: "buyer",
              order_id: "ord1",
              order_number: "CM-001001-1",
              created_at: "2026-12-24T05:00:00Z",
              read: false,
            },
          ],
          total: 1,
          unread: 1,
          next_offset: null,
        }),
    });

    renderApp("/notifications");

    expect(
      await screen.findByText(
        "The seller takes back order CM-001001-1. Open it to see how the item goes back.",
      ),
    ).toBeVisible();
  });
});
