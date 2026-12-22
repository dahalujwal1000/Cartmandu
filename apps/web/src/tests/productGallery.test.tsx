import {
  act,
  createEvent,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";

import type { ProductImage } from "../api/client";
import { ProductGallery } from "../features/catalog/ProductGallery";
import i18n from "../i18n";

const WIDTH = 360;

function photo(name: string): ProductImage {
  return {
    url: `/catalogue/abo/${name}.webp`,
    thumb: `/catalogue/abo/${name}-480.webp`,
    alt: "Desk lamp",
    credit_name: "Amazon.com",
    source: "abo",
  };
}
const THREE = [photo("front"), photo("back"), photo("plug")];
const UNSPLASH: ProductImage = {
  url: "https://images.unsplash.com/photo-1?fit=max&q=80&w=1080",
  thumb: "https://images.unsplash.com/photo-1?fit=max&q=80&w=400",
  alt: "Desk lamp",
  credit_name: "Asha",
  source: "unsplash",
};

/** The gallery on a product page that was opened from the home page. */
function renderGallery(images: ProductImage[]) {
  const router = createMemoryRouter(
    [
      { path: "/", element: <p>Home page</p> },
      { path: "/products/lamp", element: <ProductGallery images={images} /> },
    ],
    { initialEntries: ["/", "/products/lamp"] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

const strip = () => screen.getAllByRole("group", { name: "Product photos" })[0]!;
const onPage = (n: number) =>
  screen.getByRole("button", { name: new RegExp(`Enlarge photo ${n} `) });
const small = (n: number) => screen.getByRole("button", { name: `Photo ${n}` });
const viewer = () => screen.getByRole("dialog", { name: "Product photos" });
const picture = (n: number) =>
  within(viewer()).getByRole("button", { name: new RegExp(`Zoom .* photo ${n}$`) });
const photosIn = (box: HTMLElement) => [...box.querySelectorAll("img")];

const filesIn = (box: HTMLElement) =>
  photosIn(box).map((img) => img.getAttribute("src")?.split("/").at(-1));

/** jsdom has no layout: give the row a width, then leave it where a swipe would. */
function swipeTo(n: number, row = strip()) {
  Object.defineProperty(row, "clientWidth", { configurable: true, value: WIDTH });
  row.scrollLeft = (n - 1) * WIDTH;
  fireEvent.scroll(row);
}

/** A tap at a given moment, so a later tap is not taken for the second half of a double tap. */
function tap(target: HTMLElement, at: number, clientX = 0) {
  const click = createEvent.click(target, { detail: 1, clientX });
  Object.defineProperty(click, "timeStamp", { value: at });
  fireEvent(target, click);
}

afterEach(async () => {
  await i18n.changeLanguage("en");
});

describe("photos on the product page", () => {
  // Not with loading="lazy": Chrome loads ahead in a row like this, all of it.
  it("numbers every photo and downloads only the one on screen", () => {
    renderGallery(THREE);
    expect(onPage(1)).toHaveTextContent("1/3");
    expect(onPage(3)).toHaveTextContent("3/3");
    expect(filesIn(strip())).toEqual(["front.webp"]);
  });

  // React 18 sets attributes in the order they are written, and Safari and Firefox start the
  // download as soon as src is set.
  it("says a small photo can wait before it names the file", () => {
    renderGallery(THREE);
    const names = photosIn(small(2))[0]!.getAttributeNames();
    expect(names.indexOf("loading")).toBeLessThan(names.indexOf("src"));
  });

  it("fetches the next photo as soon as a swipe starts", () => {
    renderGallery(THREE);
    swipeTo(1.1);
    expect(filesIn(strip())).toEqual(["front.webp", "back.webp"]);
    expect(small(1)).toHaveAttribute("aria-pressed", "true");
  });

  it("follows a swipe and loads the next photo ahead", () => {
    renderGallery(THREE);
    swipeTo(2);
    expect(small(2)).toHaveAttribute("aria-pressed", "true");
    expect(small(1)).toHaveAttribute("aria-pressed", "false");
    expect([1, 2, 3].map((n) => onPage(n).tabIndex)).toEqual([-1, 0, -1]);
    expect(filesIn(strip())).toEqual(["front.webp", "back.webp", "plug.webp"]);
  });

  it("moves to the photo a shopper picks from the small ones", async () => {
    renderGallery(THREE);
    swipeTo(1);
    await userEvent.click(small(3));
    expect(strip().scrollLeft).toBe(2 * WIDTH);
    expect(small(3)).toHaveAttribute("aria-pressed", "true");
  });

  it("shows neither a count nor small photos when there is one photo", () => {
    renderGallery([UNSPLASH]);
    expect(screen.getByRole("button", { name: "Desk lamp Enlarge photo" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Photo 1" })).toBeNull();
    expect(screen.queryByText("1/1")).toBeNull();
  });

  it("does not offer to enlarge a photo it cannot show", () => {
    renderGallery(THREE);
    swipeTo(2);
    fireEvent.error(photosIn(strip())[1]!);
    expect(within(strip()).getByRole("img", { name: "No photo yet" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Enlarge photo 2/ })).toBeNull();
    expect(onPage(3)).toBeInTheDocument();
  });

  it("shows the placeholder for a product without photos", () => {
    renderGallery([]);
    expect(screen.getByRole("img", { name: "No photo yet" })).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("does not enlarge the drawing that replaces a wrong stock photo", () => {
    renderGallery([
      { ...UNSPLASH, url: "https://images.unsplash.com/photo-1552346154-21d32810aba3?w=1080" },
    ]);
    expect(screen.getByRole("img", { name: "Formal shoe illustration" })).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("photos in full screen", () => {
  it("has the photos on both sides ready, and no others", async () => {
    renderGallery([...THREE, photo("side"), photo("box")]);
    swipeTo(3);
    await userEvent.click(onPage(3));
    expect(filesIn(viewer())).toEqual(["back.webp", "plug.webp", "side.webp"]);
  });

  it("opens the photo that was tapped", async () => {
    renderGallery(THREE);
    swipeTo(2);
    await userEvent.click(onPage(2));
    expect(viewer()).toBeVisible();
    expect(within(viewer()).getByRole("status")).toHaveTextContent("Photo 2 of 3");
  });

  it("closes with the phone's Back button and returns focus to the photo last seen", async () => {
    const router = renderGallery(THREE);
    await userEvent.click(onPage(1));
    await userEvent.click(within(viewer()).getByRole("button", { name: "Next photo" }));
    await act(() => router.navigate(-1));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(router.state.location.pathname).toBe("/products/lamp");
    expect(onPage(2)).toHaveFocus();
    expect(small(2)).toHaveAttribute("aria-pressed", "true");
    expect(document.body.style.overflow).toBe("");
  });

  it("closes with Escape", async () => {
    const router = renderGallery(THREE);
    await userEvent.click(onPage(1));
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(router.state.location.pathname).toBe("/products/lamp");
  });

  it("stays on the product page when close is pressed twice", async () => {
    const router = renderGallery(THREE);
    await userEvent.click(onPage(1));
    const close = within(viewer()).getByRole("button", { name: "Close photos" });
    act(() => {
      close.click();
      close.click();
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(router.state.location.pathname).toBe("/products/lamp");
  });

  it("steps through the photos with the buttons and stops at both ends", async () => {
    renderGallery(THREE);
    await userEvent.click(onPage(1));
    const previous = within(viewer()).getByRole("button", { name: "Previous photo" });
    const next = within(viewer()).getByRole("button", { name: "Next photo" });
    const position = within(viewer()).getByRole("status");
    expect(previous).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(previous);
    expect(position).toHaveTextContent("Photo 1 of 3");
    await userEvent.click(next);
    await userEvent.click(next);
    await userEvent.click(next);
    expect(position).toHaveTextContent("Photo 3 of 3");
    expect(next).toHaveAttribute("aria-disabled", "true");
    expect(next).toHaveFocus();
  });

  it("steps through the photos with the arrow keys and takes the focus along", async () => {
    renderGallery(THREE);
    await userEvent.click(onPage(1));
    act(() => picture(1).focus());
    await userEvent.keyboard("{ArrowRight}");
    expect(within(viewer()).getByRole("status")).toHaveTextContent("Photo 2 of 3");
    expect(picture(2)).toHaveFocus();
    await userEvent.keyboard("{ArrowLeft}");
    expect(picture(1)).toHaveFocus();
  });

  it("leaves Alt and the left arrow to the browser, which goes back with it", async () => {
    renderGallery(THREE);
    swipeTo(2);
    await userEvent.click(onPage(2));
    await userEvent.keyboard("{Alt>}{ArrowLeft}{/Alt}");
    expect(within(viewer()).getByRole("status")).toHaveTextContent("Photo 2 of 3");
  });

  it("zooms in with a tap, out with the next, and starts afresh on another photo", async () => {
    renderGallery(THREE);
    await userEvent.click(onPage(1));
    expect(picture(1)).toHaveAccessibleName("Desk lamp Zoom in on photo 1");
    expect(within(viewer()).getByText("Tap the photo to zoom in")).toBeInTheDocument();
    tap(picture(1), 1_000);
    expect(picture(1)).toHaveAccessibleName("Desk lamp Zoom out of photo 1");
    expect(within(viewer()).getByText("Tap again to zoom out")).toBeInTheDocument();
    tap(picture(1), 5_000);
    expect(picture(1)).toHaveAccessibleName("Desk lamp Zoom in on photo 1");
    tap(picture(1), 9_000);
    await userEvent.click(within(viewer()).getByRole("button", { name: "Next photo" }));
    expect(within(viewer()).queryByRole("button", { name: /Zoom out/ })).toBeNull();
  });

  it("stays zoomed in when the mouse drags the photo instead of clicking it", async () => {
    renderGallery(THREE);
    await userEvent.click(onPage(1));
    tap(picture(1), 1_000);
    fireEvent.mouseDown(picture(1), { clientX: 200 });
    tap(picture(1), 5_000, 120);
    expect(picture(1)).toHaveAccessibleName("Desk lamp Zoom out of photo 1");
    // The browser's own drag would show a ghost of the picture and stop it from following.
    expect(photosIn(picture(1))[0]).toHaveAttribute("draggable", "false");
    fireEvent.mouseDown(picture(1), { clientX: 200 });
    tap(picture(1), 9_000, 203);
    expect(picture(1)).toHaveAccessibleName("Desk lamp Zoom in on photo 1");
  });

  it("takes a double tap as one zoom, not in and straight out again", async () => {
    renderGallery([UNSPLASH]);
    await userEvent.click(screen.getByRole("button", { name: /Enlarge photo/ }));
    tap(picture(1), 1_000);
    tap(picture(1), 1_200);
    expect(picture(1)).toHaveAccessibleName("Desk lamp Zoom out of photo 1");
  });

  it("asks Unsplash for a larger file only while zoomed in", async () => {
    renderGallery([UNSPLASH]);
    await userEvent.click(screen.getByRole("button", { name: /Enlarge photo/ }));
    expect(photosIn(picture(1)).map((img) => img.src)).toEqual([UNSPLASH.url]);
    tap(picture(1), 1_000);
    expect(photosIn(picture(1)).map((img) => new URL(img.src).searchParams.get("w"))).toEqual([
      "1080",
      "1600",
    ]);
  });

  it("shows the placeholder for a photo that fails, without a zoom", async () => {
    renderGallery(THREE);
    await userEvent.click(onPage(1));
    fireEvent.error(photosIn(viewer())[1]!);
    await userEvent.click(within(viewer()).getByRole("button", { name: "Next photo" }));
    expect(within(viewer()).getByRole("img", { name: "No photo yet" })).toBeInTheDocument();
    expect(within(viewer()).getAllByRole("button", { name: /Zoom in/ })).toHaveLength(2);
    expect(within(viewer()).queryByText("Tap the photo to zoom in")).toBeNull();
  });

  it("speaks Nepali", async () => {
    await i18n.changeLanguage("ne");
    renderGallery(THREE);
    const second = screen.getByRole("button", { name: /३ मध्ये फोटो २ ठूलो पारेर हेर्नुहोस्/ });
    expect(second).toHaveTextContent("२/३");
    await userEvent.click(second);
    const dialog = screen.getByRole("dialog", { name: "सामानका फोटो" });
    expect(within(dialog).getByRole("status")).toHaveTextContent("३ मध्ये फोटो २");
    expect(within(dialog).getByRole("button", { name: "अर्को फोटो" })).toBeVisible();
    expect(within(dialog).getByRole("button", { name: /फोटो २ ठूलो पार्नुहोस्/ })).toBeVisible();
  });
});
