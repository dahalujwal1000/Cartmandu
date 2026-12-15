import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { json, mockApi, problem } from "./mockApi";
import { renderApp } from "./renderApp";

const PRODUCT = {
  id: "p1",
  slug: "kettle-1",
  name_en: "Electric Kettle",
  name_ne: null,
  brand: null,
  description: null,
  colour: null,
  material: null,
  category: { slug: "home", name_en: "Home", name_ne: null },
  parent_category: null,
  mrp_paisa: null,
  best_price_paisa: 200000,
  is_local_product: false,
  images: [],
  variants: [],
  price_history: [],
  lowest_in_30_days: false,
};
const BUYER = {
  id: "00000000-0000-4000-8000-000000000021",
  email: "maya@example.com",
  full_name: "Maya Gurung",
  role: "buyer",
  is_guest: false,
  seller_profile: null,
};

function review(id: string, rating: number, extra: object = {}) {
  return {
    id,
    rating,
    title: `Title ${id}`,
    body: `Body of review ${id}.`,
    author_name: "Sita T.",
    verified_purchase: true,
    helpful_count: 0,
    created_at: "2026-12-05T08:00:00Z",
    edited_at: null,
    ...extra,
  };
}

const PAGE = {
  summary: { count: 3, average: 4.3, stars: [0, 0, 1, 0, 2] },
  items: [review("r1", 5, { helpful_count: 2 }), review("r2", 5), review("r3", 3)],
  total: 3,
  next_offset: null,
};
const EMPTY = {
  summary: { count: 0, average: null, stars: [0, 0, 0, 0, 0] },
  items: [],
  total: 0,
  next_offset: null,
};

const BASE = {
  "GET /api/v1/products/kettle-1": () => json(PRODUCT),
};

function signedInBuyer() {
  document.cookie = "tcn_csrf=csrf-token-123; path=/";
  return { "GET /api/v1/auth/me": () => json(BUYER) };
}

afterEach(() => {
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

function section() {
  return screen.getByRole("region", { name: "Customer reviews" });
}

describe("product reviews", () => {
  it("shows the summary, the reviews and the rating under the title", async () => {
    mockApi({ ...BASE, "GET /api/v1/products/kettle-1/reviews": () => json(PAGE) });

    renderApp("/products/kettle-1");

    expect(
      await screen.findByRole("link", { name: /Rated 4.3 out of 5 4.3 3 reviews/ }),
    ).toHaveAttribute("href", "#reviews");
    const reviews = section();
    expect(within(reviews).getByText("3 verified reviews")).toBeVisible();
    expect(within(reviews).getByRole("heading", { name: "Title r1" })).toBeVisible();
    expect(within(reviews).getAllByText("Verified purchase")).toHaveLength(3);
    expect(within(reviews).getByText("2 people found this helpful")).toBeVisible();
    expect(within(reviews).getByText("Bought this? Sign in to write a review.")).toBeVisible();
  });

  it("shows a buyer's photos with their review", async () => {
    const photo = {
      url: "/api/v1/media/m1/1200.webp",
      thumb: "/api/v1/media/m1/640.webp",
      alt: "Buyer's photo",
      source: "upload",
      media_id: "m1",
    };
    mockApi({
      ...BASE,
      "GET /api/v1/products/kettle-1/reviews": () =>
        json({ ...PAGE, items: [review("r1", 5, { photos: [photo] })] }),
    });

    renderApp("/products/kettle-1");
    const img = await within(
      await screen.findByRole("region", { name: "Customer reviews" }),
    ).findByRole("img", { name: "Buyer's photo 1" });
    expect(img).toHaveAttribute("src", photo.thumb);
    expect(img.closest("a")).toHaveAttribute("href", photo.url);
  });

  it("says when there are none, without a rating line", async () => {
    mockApi({ ...BASE, "GET /api/v1/products/kettle-1/reviews": () => json(EMPTY) });

    renderApp("/products/kettle-1");

    expect(
      await screen.findByText("No reviews yet. Shoppers who receive this product can review it."),
    ).toBeVisible();
    expect(screen.queryByRole("link", { name: /reviews$/ })).toBeNull();
  });

  it("filters by star and sorts", async () => {
    const { requests } = mockApi({
      ...BASE,
      "GET /api/v1/products/kettle-1/reviews": () => json(PAGE),
    });
    const user = userEvent.setup();

    renderApp("/products/kettle-1");
    const fives = await screen.findByRole("button", { name: /^5 stars/ });
    await user.click(fives);
    await user.selectOptions(screen.getByLabelText("Sort by"), "recent");

    await waitFor(() => {
      const last = new URL(requests.filter((r) => r.url.includes("/reviews"))!.at(-1)!.url);
      expect(last.searchParams.get("rating")).toBe("5");
      expect(last.searchParams.get("sort")).toBe("recent");
    });
    expect(fives).toHaveAttribute("aria-pressed", "true");
  });

  it("lets a buyer who received it write a review", async () => {
    let posted = false;
    const { requests } = mockApi({
      ...BASE,
      ...signedInBuyer(),
      "GET /api/v1/products/kettle-1/reviews": () => json(posted ? PAGE : EMPTY),
      "GET /api/v1/products/kettle-1/reviews/mine": () =>
        json({
          can_review: !posted,
          review: posted ? review("mine", 4, { author_name: "Maya G." }) : null,
          helpful_review_ids: [],
        }),
      "POST /api/v1/products/kettle-1/reviews": () => {
        posted = true;
        return json(review("mine", 4), 201);
      },
    });
    const user = userEvent.setup();

    renderApp("/products/kettle-1");
    await user.click(await screen.findByRole("button", { name: "Write a review" }));
    await user.click(screen.getByRole("button", { name: "Post review" }));

    expect(screen.getByText("Choose 1 to 5 stars.")).toBeVisible();
    expect(screen.getByText("Write 10 to 2,000 characters.")).toBeVisible();
    expect(requests.some((r) => r.method === "POST" && !r.url.endsWith("/viewed"))).toBe(false);

    await user.click(screen.getByLabelText("4 stars"));
    await user.type(screen.getByLabelText(/Headline/), "Good kettle");
    await user.type(screen.getByLabelText("Your review"), "Boils fast and the lid shuts well.");
    await user.click(screen.getByRole("button", { name: "Post review" }));

    expect(await screen.findByText("Your review")).toBeVisible();
    const post = requests.find((r) => r.method === "POST" && !r.url.endsWith("/viewed"))!;
    expect(await post.json()).toEqual({
      rating: 4,
      title: "Good kettle",
      body: "Boils fast and the lid shuts well.",
      photo_ids: [],
    });
  });

  it("tells a buyer who has not received it that they cannot review", async () => {
    mockApi({
      ...BASE,
      ...signedInBuyer(),
      "GET /api/v1/products/kettle-1/reviews": () => json(PAGE),
      "GET /api/v1/products/kettle-1/reviews/mine": () =>
        json({ can_review: false, review: null, helpful_review_ids: [] }),
    });

    renderApp("/products/kettle-1");

    expect(
      await screen.findByText(
        "Only shoppers who received this product in a completed order can review it.",
      ),
    ).toBeVisible();
    expect(screen.queryByRole("button", { name: "Write a review" })).toBeNull();
  });

  it("marks a review helpful and takes it back", async () => {
    let voted = false;
    const { requests } = mockApi({
      ...BASE,
      ...signedInBuyer(),
      "GET /api/v1/products/kettle-1/reviews": () => json(PAGE),
      "GET /api/v1/products/kettle-1/reviews/mine": () =>
        json({ can_review: false, review: null, helpful_review_ids: voted ? ["r2"] : [] }),
      "PUT /api/v1/reviews/r2/helpful": () => {
        voted = true;
        return json({ helpful_count: 1, voted: true });
      },
      "DELETE /api/v1/reviews/r2/helpful": () => {
        voted = false;
        return json({ helpful_count: 0, voted: false });
      },
    });
    const user = userEvent.setup();

    renderApp("/products/kettle-1");
    await screen.findByRole("heading", { name: "Title r2" });
    const second = screen
      .getAllByRole("listitem")
      .find((li) => within(li).queryByText("Title r2"))!;
    await user.click(within(second).getByRole("button", { name: "Helpful" }));

    expect(await within(second).findByRole("button", { name: "Marked helpful" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await user.click(within(second).getByRole("button", { name: "Marked helpful" }));
    await within(second).findByRole("button", { name: "Helpful" });
    expect(requests.filter((r) => r.url.endsWith("/r2/helpful")).map((r) => r.method)).toEqual([
      "PUT",
      "DELETE",
    ]);
  });

  it("edits and deletes the buyer's own review, and hides voting on it", async () => {
    let exists = true;
    const mine = review("r2", 5, { author_name: "Maya G." });
    const { requests } = mockApi({
      ...BASE,
      ...signedInBuyer(),
      "GET /api/v1/products/kettle-1/reviews": () => json(PAGE),
      "GET /api/v1/products/kettle-1/reviews/mine": () =>
        json({ can_review: !exists, review: exists ? mine : null, helpful_review_ids: [] }),
      "PATCH /api/v1/reviews/r2": () => json({ ...mine, rating: 3 }),
      "DELETE /api/v1/reviews/r2": () => {
        exists = false;
        return json(null, 204);
      },
    });
    const user = userEvent.setup();

    renderApp("/products/kettle-1");
    await screen.findByText("Your review");
    const own = screen.getAllByRole("listitem").find((li) => within(li).queryByText("Title r2"))!;
    expect(within(own).getByText("You")).toBeVisible();
    expect(within(own).queryByRole("button", { name: "Helpful" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Edit" }));
    expect(screen.getByLabelText("Your review")).toHaveValue("Body of review r2.");
    await user.click(screen.getByLabelText("3 stars"));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(requests.some((r) => r.method === "PATCH")).toBe(true));
    expect(await requests.find((r) => r.method === "PATCH")!.json()).toMatchObject({ rating: 3 });

    await user.click(await screen.findByRole("button", { name: "Delete" }));
    await user.click(screen.getByRole("button", { name: "Yes, delete" }));
    expect(await screen.findByRole("button", { name: "Write a review" })).toBeVisible();
  });

  it("tells the author their review is held for a check", async () => {
    mockApi({
      ...BASE,
      ...signedInBuyer(),
      "GET /api/v1/products/kettle-1/reviews": () => json(EMPTY),
      "GET /api/v1/products/kettle-1/reviews/mine": () =>
        json({
          can_review: false,
          review: review("r9", 5, { status: "held" }),
          helpful_review_ids: [],
        }),
    });

    renderApp("/products/kettle-1");
    expect(await screen.findByText(/automatic check has held this review/)).toBeVisible();
  });

  it("explains a refused review", async () => {
    mockApi({
      ...BASE,
      ...signedInBuyer(),
      "GET /api/v1/products/kettle-1/reviews": () => json(EMPTY),
      "GET /api/v1/products/kettle-1/reviews/mine": () =>
        json({ can_review: true, review: null, helpful_review_ids: [] }),
      "POST /api/v1/products/kettle-1/reviews": () => problem(409, "review_exists"),
    });
    const user = userEvent.setup();

    renderApp("/products/kettle-1");
    await user.click(await screen.findByRole("button", { name: "Write a review" }));
    await user.click(screen.getByLabelText("5 stars"));
    await user.type(screen.getByLabelText("Your review"), "Works exactly as described.");
    await user.click(screen.getByRole("button", { name: "Post review" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "You have already reviewed this product. Edit your review instead.",
    );
  });
});

describe("photo sizes (M13)", () => {
  it("offers all three widths for uploaded photos only", async () => {
    const { mediaSrcSet } = await import("../features/catalog/ProductImage");
    expect(mediaSrcSet("/api/v1/media/m1/640.webp")).toBe(
      "/api/v1/media/m1/320.webp 320w, /api/v1/media/m1/640.webp 640w, /api/v1/media/m1/1200.webp 1200w",
    );
    expect(mediaSrcSet("/catalogue/abo/abc.webp")).toBeUndefined();
    expect(mediaSrcSet("https://images.unsplash.com/photo-1?w=800")).toBeUndefined();
  });
});
