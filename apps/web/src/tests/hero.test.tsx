import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { HeroCarousel } from "../features/storefront/HeroCarousel";
import { json, mockApi } from "./mockApi";
import { renderApp } from "./renderApp";

const slides = ["Gifts", "Devices", "Deals"].map((title) => ({
  id: title,
  title,
  content: (
    <h1>
      <a href={"/" + title}>{title}</a>
    </h1>
  ),
}));
const active = () => screen.getByRole("heading").textContent;
const advance = (ms = 6000) =>
  act(() => {
    vi.advanceTimersByTime(ms);
  });

describe("home carousel", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("advances every six seconds, hides outgoing links and wraps to the start", () => {
    render(<HeroCarousel slides={slides} />);
    advance(5999);
    expect(active()).toBe("Gifts");
    advance(1);
    expect(active()).toBe("Devices");
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.getByText("Gifts").closest("[aria-hidden]")).toBeTruthy();
    advance(450);
    expect(screen.queryByText("Gifts")).toBeNull();
    advance(5550);
    expect(active()).toBe("Deals");
    advance();
    expect(active()).toBe("Gifts");
  });

  it("honours manual pause across visibility changes and gives a full interval after play", () => {
    render(<HeroCarousel slides={slides} />);
    const hidden = vi.spyOn(document, "hidden", "get");
    hidden.mockReturnValue(true);
    fireEvent(document, new Event("visibilitychange"));
    advance();
    expect(active()).toBe("Gifts");
    fireEvent.click(screen.getByRole("button", { name: "Pause slideshow" }));
    hidden.mockReturnValue(false);
    fireEvent(document, new Event("visibilitychange"));
    advance();
    expect(active()).toBe("Gifts");
    fireEvent.click(screen.getByRole("button", { name: "Play slideshow" }));
    advance(5999);
    expect(active()).toBe("Gifts");
    advance(1);
    expect(active()).toBe("Devices");
  });

  it("waits for the carousel to be back on screen and the mouse to leave before resuming", () => {
    let update: (entries: { isIntersecting: boolean }[]) => void;
    const disconnect = vi.fn();
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(callback: typeof update) {
          update = callback;
        }
        observe = vi.fn();
        disconnect = disconnect;
      },
    );
    const { container, unmount } = render(<HeroCarousel slides={slides} />);
    const carousel = container.querySelector(".hero-carousel")!;
    function mouse(type: string) {
      const event = new MouseEvent(type, { bubbles: true });
      Object.defineProperty(event, "pointerType", { value: "mouse" });
      fireEvent(carousel, event);
    }
    act(() => update([{ isIntersecting: false }]));
    advance();
    expect(active()).toBe("Gifts");
    mouse("pointerover");
    act(() => update([{ isIntersecting: true }]));
    advance();
    expect(active()).toBe("Gifts");
    mouse("pointerout");
    advance();
    expect(active()).toBe("Devices");
    unmount();
    expect(disconnect).toHaveBeenCalledOnce();
  });

  it("supports keyboard, previous, next and dot navigation while focus holds rotation", () => {
    render(<HeroCarousel slides={slides} />);
    const link = screen.getByRole("link");
    act(() => link.focus());
    advance();
    expect(active()).toBe("Gifts");
    fireEvent.keyDown(link, { key: "ArrowLeft" });
    expect(active()).toBe("Deals");
    advance();
    expect(active()).toBe("Deals");
    fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
    expect(active()).toBe("Gifts");
    fireEvent.click(screen.getByRole("button", { name: "Previous collection" }));
    expect(active()).toBe("Deals");
    fireEvent.click(screen.getByRole("button", { name: "Next collection" }));
    expect(active()).toBe("Gifts");
    const dot = screen.getByRole("button", { name: "Show Devices (2 of 3)" });
    fireEvent.click(dot);
    expect(dot).toHaveAttribute("aria-current", "true");
    expect(active()).toBe("Devices");
  });

  /** Drags on the stage from x = 160 through `path` ([x, y, ms since the start]), then lets go. */
  function dragger(container: HTMLElement) {
    const stage = container.querySelector<HTMLElement>(".hero-stage")!;
    stage.setPointerCapture = vi.fn();
    Object.defineProperty(stage, "clientWidth", { value: 340 });
    function pointer(type: string, clientX: number, clientY: number, at: number) {
      const event = new MouseEvent(type, { bubbles: true, clientX, clientY });
      Object.defineProperties(event, {
        pointerId: { value: 1 },
        isPrimary: { value: true },
        timeStamp: { value: 1000 + at }, // React reads a time of 0 as "none"
      });
      fireEvent(stage, event);
    }
    function drag(path: [x: number, y: number, at: number][], end = "pointerup") {
      pointer("pointerdown", 160, 100, 0);
      for (const point of path) pointer("pointermove", ...point);
      pointer(end, ...path.at(-1)!);
    }
    return { stage, drag };
  }

  it("leaves vertical scrolls, slow short drags and cancelled gestures alone and suppresses swipe clicks", () => {
    const { container } = render(<HeroCarousel slides={slides} />);
    const { stage, drag } = dragger(container);
    drag([[90, 230, 300]]);
    expect(stage.setPointerCapture).not.toHaveBeenCalled();
    drag([[140, 102, 300]]);
    drag([[30, 100, 300]], "pointercancel");
    expect(active()).toBe("Gifts");
    drag([[40, 100, 600]]);
    expect(active()).toBe("Devices");
    expect(fireEvent.click(screen.getByRole("link"), { detail: 1 })).toBe(false);
    drag([[280, 100, 600]]);
    expect(active()).toBe("Gifts");
  });

  it("turns on a quick flick as well as on a long drag", () => {
    const { container } = render(<HeroCarousel slides={slides} />);
    const { drag } = dragger(container);
    // The same 40px: ignored when slow, taken when quick, and also when it follows a pause.
    drag([[120, 100, 400]]);
    expect(active()).toBe("Gifts");
    drag([[120, 100, 80]]);
    expect(active()).toBe("Devices");
    drag([
      [150, 100, 100],
      [150, 100, 900],
      [120, 100, 960],
    ]);
    expect(active()).toBe("Deals");
  });

  it("stays when a long drag is flicked back before letting go", () => {
    const { container } = render(<HeroCarousel slides={slides} />);
    dragger(container).drag([
      [40, 100, 400],
      [70, 100, 440],
    ]);
    expect(active()).toBe("Gifts");
  });

  it("glides back when let go early, and only then drops the neighbour it had shown", () => {
    const { container } = render(<HeroCarousel slides={slides} />);
    const carousel = container.querySelector(".hero-carousel")!;
    dragger(container).drag([[125, 100, 400]]);
    expect(carousel).toHaveAttribute("data-settling", "true");
    expect(screen.getByText("Devices")).toBeInTheDocument();
    advance(200);
    expect(carousel).not.toHaveAttribute("data-settling");
    expect(screen.queryByText("Devices")).toBeNull();
    expect(active()).toBe("Gifts");
  });

  it("keeps manual navigation without animation under reduced motion", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("prefers-reduced-motion"),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    render(<HeroCarousel slides={slides} />);
    advance(18000);
    expect(active()).toBe("Gifts");
    expect(screen.queryByRole("button", { name: "Pause slideshow" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Next collection" }));
    expect(active()).toBe("Devices");
    expect(screen.queryByText("Gifts")).toBeNull();
  });

  it("removes controls when the selected collection sells out and only one remains", () => {
    const { rerender } = render(<HeroCarousel slides={slides} />);
    advance();
    rerender(<HeroCarousel slides={slides.slice(0, 1)} />);
    advance();
    expect(active()).toBe("Gifts");
    expect(screen.queryByRole("button")).toBeNull();
  });
});

it("shows only stocked collections and loads the matching product photo on selection", async () => {
  const categories = ["nepali-handicrafts", "electronic-devices", "home-lifestyle"];
  mockApi({
    "GET /api/v1/categories": () =>
      json(categories.map((slug) => ({ slug, name_en: slug, children: [] }))),
    "GET /api/v1/products": (request) => {
      const category = new URL(request.url).searchParams.get("category");
      const slug = category === "electronic-devices" ? "phone" : "notebook";
      return json({
        items: category
          ? [
              {
                slug,
                name_en: slug,
                in_stock: category !== "home-lifestyle",
                image: { thumb: "/" + slug + ".webp", source: "abo" },
              },
            ]
          : [],
        next_cursor: null,
      });
    },
  });
  renderApp("/");
  const hero = within(screen.getByRole("region", { name: "Featured collection" }));
  const devices = await hero.findByRole("button", { name: "Show Everyday tech (2 of 2)" });
  expect(hero.getByRole("heading")).toHaveTextContent("Gifts from Nepal");
  expect(hero.queryByAltText("phone")).toBeNull();
  fireEvent.click(devices);
  expect(hero.getByRole("link", { name: "Shop devices" })).toHaveAttribute(
    "href",
    "/c/electronic-devices",
  );
  expect(hero.getByRole("link", { name: "phone" })).toHaveAttribute("href", "/products/phone");
});

it("shows a phone you can make out beside the laptop, not the near-black photo", async () => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === "(width >= 48rem)",
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  try {
    const slugs = [
      "apple-iphone-15-128gb",
      "hp-victus-15-core-i5-rtx-2050",
      "apple-macbook-air-m2-8gb-256gb",
      "xiaomi-redmi-13c-6gb-128gb",
    ];
    mockApi({
      "GET /api/v1/categories": () =>
        json([{ slug: "electronic-devices", name_en: "Electronic Devices", children: [] }]),
      "GET /api/v1/products": (request) => {
        const items = slugs.map((slug) => ({
          slug,
          name_en: slug,
          in_stock: true,
          image: { thumb: "/" + slug + ".webp", source: "unsplash" },
        }));
        const inCategory = new URL(request.url).searchParams.has("category");
        return json({ items: inCategory ? items : [], next_cursor: null });
      },
    });
    renderApp("/");
    const hero = within(screen.getByRole("region", { name: "Featured collection" }));
    expect(await hero.findByRole("link", { name: "Shop devices" })).toBeVisible();
    expect(hero.getAllByRole("img").map((photo) => photo.getAttribute("alt"))).toEqual([
      "apple-macbook-air-m2-8gb-256gb",
      "xiaomi-redmi-13c-6gb-128gb",
    ]);
  } finally {
    vi.unstubAllGlobals();
  }
});
