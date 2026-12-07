import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import i18n from "../i18n";
import { mockApi } from "./mockApi";
import { renderApp } from "./renderApp";

afterEach(async () => {
  await i18n.changeLanguage("en");
});

describe("home page", () => {
  it("shows the placeholder storefront and an online API status", async () => {
    mockApi();

    renderApp("/");

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Cartmandu");
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("API online (v0.1.0)"),
    );
  });

  it("shows an error status when the API is unreachable", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Failed to fetch"));

    renderApp("/");

    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("API unreachable"));
  });

  it("switches the interface to Nepali", async () => {
    mockApi();
    const user = userEvent.setup();

    renderApp("/");
    await user.selectOptions(screen.getByRole("combobox", { name: "Language" }), "ne");

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("कार्टमाण्डु");
    expect(document.documentElement.lang).toBe("ne");
  });
});

describe("routing", () => {
  it("shows a not-found page for unknown paths", () => {
    mockApi();

    renderApp("/nowhere");

    expect(screen.getByRole("heading", { name: "Page not found" })).toBeInTheDocument();
  });
});
