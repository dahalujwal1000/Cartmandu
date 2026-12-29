import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { json, mockApi, problem } from "./mockApi";
import { renderApp } from "./renderApp";

afterEach(() => {
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

const WORDS = "The rider asked me for more money than the order says.";
const COMPLAINT = {
  number: "C-001001",
  topic: "delivery",
  order_number: null as string | null,
  message: WORDS,
  created_at: "2099-01-01T04:00:00Z",
  answer_by: "2099-01-16",
  answer: null as string | null,
  answered_at: null as string | null,
};
const ANSWERED = {
  ...COMPLAINT,
  answer: "We talked to the rider. You get the money back.",
  answered_at: "2099-01-04T04:00:00Z",
};

const person = (role: string) => () =>
  json({
    id: "u1",
    email: `${role}@example.com`,
    full_name: "Maya Gurung",
    role,
    is_guest: false,
    seller_profile: null,
  });

type Routes = Parameters<typeof mockApi>[0];

function open(path: string, routes: Routes, role?: string) {
  if (role) document.cookie = "tcn_csrf=csrf-token-123; path=/";
  const api = mockApi({
    ...(role ? { "GET /api/v1/auth/me": person(role) } : {}),
    "GET /api/v1/site/policies": () => json(POLICIES),
    ...routes,
  });
  renderApp(path);
  return api;
}

const POLICIES = {
  return_window_days: 7,
  return_answer_days: 3,
  return_collect_days: 7,
  complaint_answer_days: 15,
  payment_timeout_minutes: 30,
  cod_deposit_percent: 10,
  cod_deposit_min_paisa: 10000,
  platform_commission_percent: 5,
  app_oldest_version: 1,
  app_newest_version: 1,
  delivery_zones: [],
};

const posted = (requests: Request[], path: string) =>
  requests.find((r) => r.method === "POST" && r.url.endsWith(path));

describe("complaining without an account", () => {
  it("gives a number and the last day for the answer", async () => {
    const { requests } = open("/complaints?order=CM-001001-1", {
      "POST /api/v1/complaints": () => json(COMPLAINT, 201),
    });
    const form = await screen.findByRole("form", { name: "Write to Cartmandu" });
    expect(await screen.findByText(/an answer within 15 days/)).toBeVisible();

    await userEvent.selectOptions(within(form).getByLabelText("What is it about?"), "delivery");
    expect(within(form).getByLabelText("Order number (if there is one)")).toHaveValue(
      "CM-001001-1",
    );
    await userEvent.type(within(form).getByLabelText("What happened?"), WORDS);
    await userEvent.type(within(form).getByLabelText("Your mobile number or email"), "9812345678");
    await userEvent.click(within(form).getByRole("button", { name: "Send complaint" }));

    const done = await screen.findByRole("status");
    expect(done).toHaveTextContent("Complaint C-001001 has arrived");
    expect(done).toHaveTextContent("You get an answer by Fri 16 Jan");
    expect(done).toHaveTextContent("Write the number down");
    expect(await posted(requests, "/complaints")!.json()).toEqual({
      topic: "delivery",
      message: WORDS,
      order_number: "CM-001001-1",
      contact: "9812345678",
    });
  });

  it("says what is missing before it sends", async () => {
    const { requests } = open("/complaints", {});
    const form = await screen.findByRole("form", { name: "Write to Cartmandu" });

    await userEvent.click(within(form).getByRole("button", { name: "Send complaint" }));

    expect(within(form).getByLabelText("What is it about?")).toHaveAccessibleDescription(
      "Choose what it is about.",
    );
    expect(within(form).getByLabelText("What happened?")).toHaveAccessibleDescription(
      "Describe it in a few words.",
    );
    expect(within(form).getByLabelText("Your mobile number or email")).toHaveAccessibleDescription(
      "Enter a mobile number or an email address.",
    );
    expect(posted(requests, "/complaints")).toBeUndefined();
  });

  it("shows the answer to whoever has the number and the contact", async () => {
    const { requests } = open("/complaints", {
      "POST /api/v1/complaints/lookup": () => json(ANSWERED),
    });
    const form = await screen.findByRole("form", { name: "Read the answer" });

    await userEvent.type(within(form).getByLabelText("Complaint number"), "C-001001");
    await userEvent.type(within(form).getByLabelText("Your mobile number or email"), "9812345678");
    await userEvent.click(within(form).getByRole("button", { name: "Show" }));

    const found = await screen.findByRole("article", { name: "Complaint C-001001" });
    expect(found).toHaveTextContent("We talked to the rider. You get the money back.");
    expect(await posted(requests, "/lookup")!.json()).toEqual({
      number: "C-001001",
      contact: "9812345678",
    });
  });

  it("says so when there is no such complaint", async () => {
    open("/complaints", {
      "POST /api/v1/complaints/lookup": () => problem(404, "complaint_not_found"),
    });
    const form = await screen.findByRole("form", { name: "Read the answer" });

    await userEvent.type(within(form).getByLabelText("Complaint number"), "C-1");
    await userEvent.type(within(form).getByLabelText("Your mobile number or email"), "98");
    await userEvent.click(within(form).getByRole("button", { name: "Show" }));

    expect(await within(form).findByRole("alert")).toHaveTextContent(
      "No complaint has this number and contact.",
    );
  });
});

describe("finding the complaint page", () => {
  it("is in the help, with the days an answer may take", async () => {
    open("/help", {});
    await userEvent.type(await screen.findByLabelText("Search help"), "complaint");
    expect(screen.getByText(/a number and an answer within 15 days/)).toBeVisible();
    const main = within(screen.getByRole("main"));
    expect(main.getByRole("link", { name: "Complaints" })).toHaveAttribute("href", "/complaints");
  });
});

describe("a buyer's complaints", () => {
  it("lists them with the answer or its last day, and asks for no contact", async () => {
    open(
      "/complaints",
      { "GET /api/v1/complaints": () => json([{ ...COMPLAINT, number: "C-001002" }, ANSWERED]) },
      "buyer",
    );

    const waiting = await screen.findByRole("article", { name: "Complaint C-001002" });
    expect(waiting).toHaveTextContent("Answer by Fri 16 Jan");
    const answered = screen.getByRole("article", { name: "Complaint C-001001" });
    expect(answered).toHaveTextContent("We talked to the rider.");
    expect(answered).not.toHaveTextContent("Answer by");
    expect(screen.queryByLabelText("Your mobile number or email")).toBeNull();
  });

  it("is for buyers, so a seller is told why there is no form", async () => {
    open("/complaints", {}, "seller");

    expect(await screen.findByText(/Only buyer accounts can shop|buyer account/i)).toBeVisible();
    expect(screen.queryByRole("form")).toBeNull();
  });

  it("is where the notification about an answer leads", async () => {
    open(
      "/notifications",
      {
        "GET /api/v1/notifications": () =>
          json({
            items: [
              {
                id: "n1",
                kind: "buyer.complaint_answered",
                audience: "buyer",
                order_id: null,
                order_number: "C-001001",
                product_slug: null,
                product_name: null,
                price_paisa: null,
                ship_by: null,
                created_at: "2099-01-04T04:00:00Z",
                read: true,
              },
            ],
            total: 1,
            unread: 0,
            next_offset: null,
          }),
        "GET /api/v1/complaints": () => json([ANSWERED]),
      },
      "buyer",
    );

    const text = await screen.findByText("Cartmandu answered your complaint C-001001.");
    await userEvent.click(text);

    expect(await screen.findByRole("article", { name: "Complaint C-001001" })).toBeVisible();
  });
});

describe("complaints in the admin panel", () => {
  const ROW = {
    ...COMPLAINT,
    id: "c1",
    name: null as string | null,
    contact: "9812345678",
    late: true,
    order_number: "CM-001001-1",
  };
  const page = (items: object[]) => json({ items, total: items.length, next_offset: null });

  it("marks what is late, links the order and sends one answer", async () => {
    let answered = false;
    const { requests } = open(
      "/admin/complaints",
      {
        "GET /api/v1/admin/complaints": () => page(answered ? [] : [ROW]),
        "POST /api/v1/admin/complaints/c1/answer": () => {
          answered = true;
          return json(null);
        },
      },
      "admin",
    );

    const card = await screen.findByRole("article", { name: "C-001001" });
    expect(card).toHaveTextContent("Late: the last day was Fri 16 Jan");
    expect(card).toHaveTextContent("Without an account");
    expect(within(card).getByRole("link", { name: "CM-001001-1" })).toHaveAttribute(
      "href",
      "/admin/orders?q=CM-001001-1",
    );
    await userEvent.type(
      within(card).getByLabelText("Answer"),
      "We talked to the rider. You get the money back.",
    );
    await userEvent.click(within(card).getByRole("button", { name: "Send answer" }));

    await waitFor(() => expect(screen.queryByRole("article")).toBeNull());
    expect(await posted(requests, "/answer")!.json()).toEqual({
      answer: "We talked to the rider. You get the money back.",
    });
  });

  it("asks for more than a word", async () => {
    const { requests } = open(
      "/admin/complaints",
      { "GET /api/v1/admin/complaints": () => page([ROW]) },
      "admin",
    );
    const card = await screen.findByRole("article", { name: "C-001001" });

    await userEvent.type(within(card).getByLabelText("Answer"), "No.");
    await userEvent.click(within(card).getByRole("button", { name: "Send answer" }));

    expect(within(card).getByRole("alert")).toHaveTextContent("Write a full sentence");
    expect(posted(requests, "/answer")).toBeUndefined();
  });
});
