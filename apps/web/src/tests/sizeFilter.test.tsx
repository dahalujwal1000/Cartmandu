import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { json, mockApi } from "./mockApi";
import { renderApp } from "./renderApp";

afterEach(() => {
  vi.unstubAllGlobals();
});

const FOOTWEAR = { slug: "mens-fashion-footwear", name_en: "Footwear", name_ne: null };
const CATEGORIES = [
  {
    id: "c1",
    slug: "mens-fashion",
    name_en: "Men's Fashion",
    name_ne: null,
    children: [{ id: "c2", ...FOOTWEAR, children: [] }],
  },
];
const RUNNER = {
  id: "p1",
  slug: "runner",
  name_en: "Runner",
  name_ne: null,
  brand: null,
  category: FOOTWEAR,
  best_price_paisa: 250_000,
  mrp_paisa: null,
  offer_count: 1,
  in_stock: true,
  cod_available: true,
  image: null,
};

const SHOES = { kind: "shoes", sizes: ["EU 41", "EU 42", "EU 43"] };
const CLOTHES = { kind: "clothes", sizes: ["M", "XL"] };
const WAIST = { kind: "waist", sizes: ["30", "32"] };

function open(path: string, sizes: object[], items: object[] = [RUNNER]) {
  const page = { items, next_cursor: null, brands: [], match: "none", sizes };
  const { requests } = mockApi({
    "GET /api/v1/categories": () => json(CATEGORIES),
    "GET /api/v1/products": () => json(page),
  });
  const asked = () =>
    new URL(requests.filter((r) => r.url.includes("/products?")).at(-1)!.url).searchParams.getAll(
      "size",
    );
  return { ...renderApp(path), user: userEvent.setup(), asked };
}

function onPhone() {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("width <"),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
}

describe("the size filter", () => {
  it("shows only products in the size, and keeps it in the address", async () => {
    const { user, asked, router } = open("/products?category=mens-fashion-footwear", [SHOES]);

    const sizes = within(await screen.findByRole("group", { name: "Shoes (EU)" }));
    await user.click(sizes.getByRole("checkbox", { name: "42" }));

    await waitFor(() => expect(asked()).toEqual(["EU 42"]));
    expect(router.state.location.search).toBe("?category=mens-fashion-footwear&size=EU+42");
    expect(await screen.findByRole("checkbox", { name: "42" })).toBeChecked();

    await user.click(screen.getByRole("checkbox", { name: "42" }));
    await waitFor(() => expect(asked()).toEqual([]));
  });

  it("finds products in any of the sizes chosen", async () => {
    const { user, asked } = open("/products?size=EU+42", [SHOES]);

    await user.click(await screen.findByRole("checkbox", { name: "43" }));

    await waitFor(() => expect(asked()).toEqual(["EU 42", "EU 43"]));
  });

  it("is open in a list of shoes, and folded where sizes of all kinds are mixed", async () => {
    const shoes = open("/products?category=mens-fashion-footwear", [SHOES]);
    const heading = await screen.findByText("Size", { selector: "summary" });
    expect(heading.closest("details")).toHaveAttribute("open");
    shoes.unmount();

    const { user } = open("/products", [SHOES, CLOTHES, WAIST]);
    const folded = await screen.findByText("Size", { selector: "summary" });
    expect(folded.closest("details")).not.toHaveAttribute("open");
    await user.click(folded);
    for (const name of ["Shoes (EU)", "Clothes", "Waist in inches"]) {
      expect(screen.getByRole("group", { name })).toBeVisible();
    }
    expect(screen.getByRole("checkbox", { name: "XL" })).toBeVisible();
  });

  it("lets parents choose by age", async () => {
    const page = { items: [RUNNER], next_cursor: null, brands: [], match: "none", sizes: [] };
    const { requests } = mockApi({
      "GET /api/v1/categories": () => json(CATEGORIES),
      "GET /api/v1/products": () => json({ ...page, ages: ["6-9 months", "2-3 years"] }),
    });
    const user = userEvent.setup();
    renderApp("/products?size=8-9+years");

    const ages = within(await screen.findByRole("group", { name: "Children's clothes, by age" }));
    // The age chosen before stays, although nothing here has it, so that it can be undone.
    expect(ages.getByRole("checkbox", { name: "8-9 years" })).toBeChecked();
    await user.click(await ages.findByRole("checkbox", { name: "2-3 years" }));

    const asked = () => new URL(requests.at(-1)!.url).searchParams.getAll("size");
    await waitFor(() => expect(asked()).toEqual(["8-9 years", "2-3 years"]));
  });

  it("is not there when nothing in the list has a size", async () => {
    open("/products", []);

    expect(await screen.findByRole("link", { name: "Runner" })).toBeVisible();
    expect(screen.queryByText("Size", { selector: "summary" })).toBeNull();
  });

  it("stays, with the size that was pressed, while the products load", async () => {
    const page = { items: [RUNNER], next_cursor: null, brands: [], match: "none", sizes: [SHOES] };
    mockApi({
      "GET /api/v1/categories": () => json(CATEGORIES),
      "GET /api/v1/products": (request) =>
        request.url.includes("size=") ? new Promise<Response>(() => {}) : json(page),
    });
    const user = userEvent.setup();
    renderApp("/products?category=mens-fashion-footwear");
    const size = await screen.findByRole("checkbox", { name: "42" });

    await user.click(size);

    expect(size).toBeVisible();
    expect(size).toBeChecked();
    expect(size).toHaveFocus();
  });

  it("can be undone when nothing is left", async () => {
    open("/products?size=EU+49", [SHOES], []);

    expect(await screen.findByRole("link", { name: "Clear all filters" })).toHaveAttribute(
      "href",
      "/products",
    );
    expect(screen.getByRole("checkbox", { name: "49" })).toBeChecked();
  });

  it("is a chip above the products on a phone", async () => {
    onPhone();
    const { user, asked } = open("/products?size=EU+42&size=XL", [SHOES, CLOTHES]);

    expect(await screen.findByRole("button", { name: "Filters (2)" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Remove Size: EU 42" }));

    await waitFor(() => expect(asked()).toEqual(["XL"]));
  });
});

describe("a product found by its size", () => {
  it("opens in that size", async () => {
    open("/products?size=EU+42", [SHOES]);

    expect(await screen.findByRole("link", { name: "Runner" })).toHaveAttribute(
      "href",
      "/products/runner?size=EU+42",
    );
  });

  it("leaves the choice to the buyer after a search in two sizes", async () => {
    open("/products?size=EU+42&size=EU+43", [SHOES]);

    expect(await screen.findByRole("link", { name: "Runner" })).toHaveAttribute(
      "href",
      "/products/runner",
    );
  });
});
