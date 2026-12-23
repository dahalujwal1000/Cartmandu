import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect, useState } from "react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LoadFailed, lazyPages } from "../app/lazyPages";
import { network } from "./network";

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

  describe("when the code does not arrive", () => {
    const missing = () =>
      Promise.reject(new TypeError("Failed to fetch dynamically imported module"));
    const original = window.location;
    const reload = vi.fn();

    beforeEach(() => {
      vi.spyOn(console, "error").mockImplementation(() => undefined); // React reports the failure
      reload.mockReset();
      Object.defineProperty(window, "location", {
        configurable: true,
        value: { ...original, reload },
      });
    });
    afterEach(() => {
      Object.defineProperty(window, "location", { configurable: true, value: original });
    });

    it("waits without a connection, and goes on when it is back", async () => {
      vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("offline"));
      network(false);
      open(missing);
      expect(await screen.findByText("Loading…")).toBeInTheDocument();
      await act(() => new Promise((done) => setTimeout(done, 50)));
      expect(screen.queryByRole("alert")).toBeNull(); // the strip under the header says why
      expect(reload).not.toHaveBeenCalled();

      network(true);

      await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    });

    it("loads afresh for the code of a new release, but only once", async () => {
      open(missing);
      await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
      expect(screen.queryByRole("alert")).toBeNull();
      cleanup();

      open(missing); // the page after the reload, whose code is still not there
      expect(await screen.findByRole("alert")).toHaveTextContent("This page did not load");
      expect(screen.getByRole("button", { name: "Retry" })).toBeVisible();
      expect(reload).toHaveBeenCalledTimes(1);
    });
  });

  it("does not load afresh when a page has a fault of its own", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    open(() =>
      Promise.resolve({
        Tasks: () => {
          throw new Error("a bug");
        },
      }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("This page did not load");
  });

  it("shows a page at once when its code is already here", async () => {
    const page = lazyPages(() => Promise.resolve({ Tasks: () => <h1>Today's tasks</h1> }));
    await page.fetch();

    render(page("Tasks"));

    expect(screen.getByRole("heading", { name: "Today's tasks" })).toBeVisible();
  });

  it("shows the next page of the same code, not the one before", async () => {
    const page = lazyPages(() =>
      Promise.resolve({ Tasks: () => <h1>Tasks</h1>, Cash: () => <h1>Cash</h1> }),
    );
    const router = createMemoryRouter([
      { path: "/", element: page("Tasks") },
      { path: "/cash", element: page("Cash") },
    ]);
    render(<RouterProvider router={router} />);
    await screen.findByRole("heading", { name: "Tasks" });

    await act(() => router.navigate("/cash"));

    expect(screen.getByRole("heading", { name: "Cash" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Tasks" })).toBeNull();
  });

  it("does not start a page over when its code arrives twice", async () => {
    const started = vi.fn();
    function Tasks() {
      const [count, setCount] = useState(0);
      useEffect(started, []);
      return <button onClick={() => setCount(count + 1)}>Done {count}</button>;
    }
    const page = lazyPages(() => Promise.resolve({ Tasks }));
    const view = render(page("Tasks"));
    await userEvent.click(await screen.findByRole("button", { name: "Done 0" }));
    await page.fetch();

    view.rerender(page("Tasks"));

    expect(screen.getByRole("button", { name: "Done 1" })).toBeVisible();
    expect(started).toHaveBeenCalledTimes(1);
  });

  it("asks again after a failed download in advance", async () => {
    const load = vi
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue({ Tasks: () => <h1>Today's tasks</h1> });
    const page = lazyPages(load);
    await page.fetch().catch(() => undefined);

    render(page("Tasks"));

    expect(await screen.findByRole("heading", { name: "Today's tasks" })).toBeVisible();
  });
});
