import { readFileSync } from "node:fs";

import { render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { LoadFailed, lazyPages } from "../app/lazyPages";

function open(load: Parameters<typeof lazyPages>[0]) {
  const page = lazyPages(load);
  render(
    <RouterProvider
      router={createMemoryRouter([
        { path: "/", errorElement: <LoadFailed />, element: page("Tasks") },
      ])}
    />,
  );
}

describe("pages that load when opened", () => {
  afterEach(() => vi.restoreAllMocks());

  it("shows the page once its code has arrived", async () => {
    open(() => Promise.resolve({ Tasks: () => <h1>Today's tasks</h1> }));
    expect(await screen.findByRole("heading", { name: "Today's tasks" })).toBeVisible();
  });

  it("offers a retry when the code does not arrive", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined); // React reports the failure
    open(() => Promise.reject(new Error("offline")));
    expect(await screen.findByRole("alert")).toHaveTextContent("This page did not load");
    expect(screen.getByRole("button", { name: "Retry" })).toBeVisible();
  });

  it("keeps seller, admin and rider screens out of the shop's own download", () => {
    const routes = readFileSync("src/app/routes.tsx", "utf8");
    expect(routes).not.toMatch(/^import .*features\/(seller|admin|rider)\//m);
  });
});
