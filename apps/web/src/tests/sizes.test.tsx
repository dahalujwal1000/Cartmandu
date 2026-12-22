import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { OptionText } from "../components/OptionText";
import i18n from "../i18n";
import { EMPTY_CART, json, mockApi } from "./mockApi";
import { renderApp } from "./renderApp";

afterEach(async () => {
  await i18n.changeLanguage("en");
});

function offer(id: string, seller: string, price: number, stock = 4) {
  return {
    id,
    seller_id: seller,
    seller_name: seller,
    seller_slug: null,
    seller_verified: true,
    price_paisa: price,
    delivery_fee_paisa: 0,
    landed_price_paisa: price,
    stock,
    cod_available: true,
    delivery_days_min: 2,
    delivery_days_max: 3,
  };
}

const variant = (id: string, size: string, offers: ReturnType<typeof offer>[]) => ({
  id,
  sku: `SKU-${id}`,
  attributes: { size },
  offers,
});

/** Patan Mart sells every size but 42, New Pasal only 41 and 42. Nobody has 43. */
const SHOE = {
  id: "p1",
  slug: "shoe",
  name_en: "Running Shoe",
  name_ne: null,
  brand: null,
  description: null,
  colour: null,
  material: null,
  category: { slug: "footwear", name_en: "Footwear", name_ne: null },
  parent_category: null,
  mrp_paisa: null,
  best_price_paisa: 250000,
  is_local_product: false,
  images: [],
  variants: [
    variant("v40", "EU 40", [offer("patan-40", "Patan Mart", 250000, 9)]),
    variant("v41", "EU 41", [
      offer("patan-41", "Patan Mart", 250000, 2),
      offer("new-41", "New Pasal", 260000),
    ]),
    variant("v42", "EU 42", [offer("new-42", "New Pasal", 260000)]),
    variant("v43", "EU 43", [offer("patan-43", "Patan Mart", 250000, 0)]),
  ],
  price_history: [],
  lowest_in_30_days: false,
};

function openShoe(path = "/products/shoe", shoe: object = SHOE) {
  const api = mockApi({
    "GET /api/v1/products/shoe": () => json(shoe),
    "POST /api/v1/cart/items": () => json(EMPTY_CART, 201),
  });
  return { ...api, ...renderApp(path), user: userEvent.setup() };
}

const sizes = () => screen.findByRole("group", { name: /^Size/ });
const added = (requests: Request[]) =>
  requests.filter((r) => r.method === "POST" && r.url.endsWith("/cart/items"));

describe("choosing a size", () => {
  it("opens in the size the buyer searched for", async () => {
    const { user } = openShoe("/products/shoe?size=EU+41");

    const picker = within(await sizes());
    expect(picker.getByRole("radio", { name: "41" })).toBeChecked();
    await user.click(picker.getByRole("radio", { name: "42" }));
    expect(picker.getByRole("radio", { name: "42" })).toBeChecked();
  });

  it("chooses nothing when the size searched for has sold out since", async () => {
    openShoe("/products/shoe?size=EU+43");

    for (const size of within(await sizes()).getAllByRole("radio")) expect(size).not.toBeChecked();
  });

  it("chooses nothing for the buyer, and says which system the sizes are in", async () => {
    openShoe();

    const group = await screen.findByRole("group", { name: "Size (EU)" });
    const choices = within(group).getAllByRole("radio");

    expect(choices.map((c) => c.parentElement?.textContent)).toEqual([
      "40",
      "41",
      "42",
      "43sold out",
    ]);
    choices.forEach((choice) => expect(choice).not.toBeChecked());
  });

  it.each(["Add to cart", "Buy now"])("asks for the size when %s is pressed", async (button) => {
    const { requests, user } = openShoe();
    const group = await sizes();

    await user.click(screen.getAllByRole("button", { name: button })[0]!);

    expect(within(group).getByRole("alert")).toHaveTextContent("Choose a size first");
    expect(within(group).getByRole("radio", { name: "40" })).toHaveFocus();
    expect(added(requests)).toHaveLength(0);
  });

  it.each([
    ["Size (waist in inches)", "mens-fashion", "mens-fashion-clothing"],
    ["Size", "sports-outdoor", "sports-outdoor-cycling"],
    ["Size", "mens-fashion", "mens-fashion-footwear"],
  ])("calls plain numbers “%s” in %s, category %s", async (heading, parent, category) => {
    openShoe("/products/shoe", {
      ...SHOE,
      category: { ...SHOE.category, slug: category },
      parent_category: { slug: parent, name_en: "Parent", name_ne: null },
      variants: ["28", "30"].map((size) => variant(size, size, [offer(size, "Patan Mart", 9000)])),
    });

    expect((await sizes()).querySelector("legend")).toHaveTextContent(heading);
    expect(await sizes()).toHaveAccessibleName(heading);
  });

  it("adds the size that was chosen", async () => {
    const { requests, router, user } = openShoe();
    const group = await sizes();

    await user.click(within(group).getByRole("radio", { name: "42" }));
    await user.click(screen.getAllByRole("button", { name: "Add to cart" })[0]!);

    await waitFor(() => expect(added(requests)).toHaveLength(1));
    expect(await added(requests)[0]!.json()).toMatchObject({ offer_id: "new-42" });
    expect(router.state.location.search).toBe("?variant=v42");
    expect(within(group).queryByRole("alert")).toBeNull();
  });

  it("does not let a sold-out size be chosen", async () => {
    openShoe();

    expect(within(await sizes()).getByRole("radio", { name: "43 sold out" })).toBeDisabled();
  });

  it("lists every seller once, and after the choice those who have that size", async () => {
    const { user } = openShoe();
    const group = await sizes();
    const sellers = () =>
      within(screen.getByRole("region", { name: /seller/ }))
        .getAllByRole("listitem")
        .map((row) => (/New Pasal|Patan Mart/.exec(row.textContent ?? "") ?? [])[0]);

    expect(sellers()).toEqual(["Patan Mart", "New Pasal"]);

    await user.click(within(group).getByRole("radio", { name: "42" }));

    expect(sellers()).toEqual(["New Pasal"]);
  });

  it("asks for the size from a seller's own button too", async () => {
    const { requests, user } = openShoe();
    const group = await sizes();
    const rows = within(screen.getByRole("region", { name: /seller/ })).getAllByRole("listitem");

    await user.click(within(rows[1]!).getByRole("button", { name: "Add to cart" }));

    expect(within(group).getByRole("alert")).toHaveTextContent("Choose a size first");
    expect(added(requests)).toHaveLength(0);
  });

  it("keeps the quantity when another size is chosen, up to its stock", async () => {
    const { user } = openShoe("/products/shoe?variant=v40");
    const group = await sizes();
    const quantity = () => screen.getByRole("combobox", { name: "Quantity" });

    await user.selectOptions(quantity(), "3");
    await user.click(within(group).getByRole("radio", { name: "42" }));
    expect(quantity()).toHaveValue("3");

    await user.click(within(group).getByRole("radio", { name: "41" }));
    expect(quantity()).toHaveValue("2");
  });

  it("opens a shared link with its size chosen", async () => {
    openShoe("/products/shoe?variant=v41");

    expect(within(await sizes()).getByRole("radio", { name: "41" })).toBeChecked();
  });

  it("keeps the seller of a sale link, but leaves the size to the buyer", async () => {
    const { user } = openShoe("/products/shoe?offer=new-42");
    const group = await sizes();
    const from = () => screen.getByText("Selected offer from").parentElement;

    within(group)
      .getAllByRole("radio")
      .forEach((choice) => expect(choice).not.toBeChecked());
    expect(from()).toHaveTextContent("New Pasal");

    await user.click(within(group).getByRole("radio", { name: "41" }));

    expect(from()).toHaveTextContent("New Pasal");
    expect(screen.queryByText(/no longer available/)).toBeNull();
  });

  it("says so when the seller of a sale link does not have the chosen size", async () => {
    const { user } = openShoe("/products/shoe?offer=new-42");
    const group = await sizes();

    await user.click(within(group).getByRole("radio", { name: "40" }));

    expect(screen.getByRole("status")).toHaveTextContent(
      "New Pasal does not have this size. This is the best offer from another seller.",
    );
  });

  it("says “from” while the price still depends on the size", async () => {
    const { user } = openShoe();
    const group = await sizes();
    expect(screen.getByText("From")).toBeVisible();

    await user.click(within(group).getByRole("radio", { name: "42" }));

    expect(screen.queryByText("From")).toBeNull();
    expect(screen.getAllByText("Rs. 2,600")[0]).toHaveClass("text-3xl");
  });

  it("asks for a size even if there is only one", async () => {
    const { requests, user } = openShoe("/products/shoe", {
      ...SHOE,
      variants: [SHOE.variants[0]],
    });
    const group = await sizes();

    await user.click(screen.getAllByRole("button", { name: "Add to cart" })[0]!);

    expect(within(group).getByRole("alert")).toBeVisible();
    expect(added(requests)).toHaveLength(0);
  });
});

describe("the option on an ordered item", () => {
  it.each([
    [{ size: "EU 41" }, "en", "Size: EU 41"],
    [{ size: "M", colour: "Blue" }, "en", "Size: M · Colour: Blue"],
    [{ size: "EU 41" }, "ne", "साइज: EU 41"],
    [{ capacity: "2 L" }, "en", "capacity: 2 L"],
  ])("names %o in %s", async (attributes, language, text) => {
    await i18n.changeLanguage(language);
    render(<OptionText attributes={attributes} />);

    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it("leaves nothing behind for a product without options", () => {
    const { container } = render(<OptionText attributes={{}} />);

    expect(container).toBeEmptyDOMElement();
  });
});
