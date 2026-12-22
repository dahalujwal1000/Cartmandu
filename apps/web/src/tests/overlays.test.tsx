import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { BuyerProtection } from "../components/BuyerProtection";
import { WhyThisAd } from "../features/ads/AdParts";
import { mockApi } from "./mockApi";
import { renderApp } from "./renderApp";

const animated = Element.prototype as unknown as { getAnimations?: () => unknown };

/** From now on every pop-up has an animation that lasts until the returned function is called. */
function holdAnimations() {
  let finish = () => {};
  const finished = new Promise<void>((resolve) => (finish = resolve));
  animated.getAnimations = () => [{ finished }];
  return () => act(async () => finish());
}

afterEach(() => {
  delete animated.getAnimations;
  vi.unstubAllGlobals();
});

describe("pop-ups on their way out", () => {
  it.each([
    ["Buyer protection", <BuyerProtection />],
    ["Why this ad?", <WhyThisAd brand="Everest Sports" audience="Sports" />],
  ])("stay until they have left, but give the page back at once: %s", async (name, page) => {
    const user = userEvent.setup();
    render(<MemoryRouter>{page}</MemoryRouter>);
    const opener = screen.getByRole("button", { name });
    await user.click(opener);
    const dialog = screen.getByRole("dialog");
    expect(document.body.style.overflow).toBe("hidden");

    const finish = holdAnimations();
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(dialog).toBeInTheDocument();
    expect(document.body.style.overflow).toBe("");
    expect(opener).toHaveFocus();
    await finish();
    expect(dialog).not.toBeInTheDocument();
  });

  it("come back when they are opened again meanwhile", async () => {
    const user = userEvent.setup();
    render(<BuyerProtection />);
    const opener = screen.getByRole("button", { name: "Buyer protection" });
    await user.click(opener);
    const finish = holdAnimations();
    await user.click(screen.getByRole("button", { name: "Close" }));
    await user.click(opener);
    await finish();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(document.body.style.overflow).toBe("hidden");
  });

  it("goes back one page only when the arrow of the phone search is tapped twice", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("width <"),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    mockApi();
    const user = userEvent.setup();
    const { router } = renderApp("/products");
    await act(() => router.navigate("/"));
    await user.click(screen.getByRole("button", { name: "Search Cartmandu" }));
    const back = screen.getByRole("button", { name: "Back" });
    const finish = holdAnimations();
    await user.click(back);
    await user.click(back);
    await finish();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(router.state.location.pathname).toBe("/");
  });

  it("frees the page as soon as the sign-in sheet starts to leave", async () => {
    mockApi();
    const user = userEvent.setup();
    const root = document.createElement("div");
    root.id = "root";
    document.body.append(root);
    renderApp("/help");
    const opener = await screen.findByRole("link", { name: "Sign in" });
    await user.click(opener);
    const dialog = screen.getByRole("dialog");
    expect(root).toHaveAttribute("inert");

    const finish = holdAnimations();
    await user.keyboard("{Escape}");
    expect(dialog).toBeInTheDocument();
    expect(dialog.closest("[data-leaving]")).not.toBeNull();
    expect(root).not.toHaveAttribute("inert");
    expect(document.body.style.overflow).toBe("");
    await finish();
    expect(dialog).not.toBeInTheDocument();
    root.remove();
  });
});
