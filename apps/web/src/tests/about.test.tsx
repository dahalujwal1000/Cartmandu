import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { mockApi } from "./mockApi";
import { renderApp } from "./renderApp";

describe("about page", () => {
  it("explains the project, links the code and is linked from the footer", async () => {
    mockApi();
    renderApp("/about");

    expect(await screen.findByRole("heading", { level: 1, name: "About Cartmandu" })).toBeVisible();
    expect(screen.getByText(/student project/)).toBeVisible();
    expect(
      screen.getByRole("heading", { name: "Your money is held until delivery" }),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "View the code on GitHub" })).toHaveAttribute(
      "href",
      "https://github.com/dahalujwal1000/Cartmandu",
    );
    expect(screen.getByRole("link", { name: "Try the demo shop" })).toHaveAttribute("href", "/");
    await waitFor(() => expect(document.title).toBe("About Cartmandu · Cartmandu"));

    const footer = screen.getByRole("navigation", { name: "More of Cartmandu" });
    expect(within(footer).getByRole("link", { name: "About Cartmandu" })).toHaveAttribute(
      "href",
      "/about",
    );
  });
});
