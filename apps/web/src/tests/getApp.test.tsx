import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import i18n from "../i18n";
import { json, mockApi, problem } from "./mockApi";
import { renderApp } from "./renderApp";

const ANDROID =
  "Mozilla/5.0 (Linux; Android 14; SM-A146P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36";
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";

const APP = () =>
  new Response(null, { headers: { "Content-Type": "application/vnd.android.package-archive" } });

/** The shop names version 7 as the newest, and this is what lies in its place. */
function shopWith(file: () => Response) {
  return mockApi({
    "GET /api/v1/site/policies": () => json({ app_newest_version: 7 }),
    "HEAD /downloads/cartmandu-7.apk": file,
  });
}

const on = (userAgent: string) =>
  vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue(userAgent);

const download = () => screen.findByRole("link", { name: "Download for Android" });

afterEach(async () => {
  vi.restoreAllMocks();
  await i18n.changeLanguage("en");
});

describe("the page with the Android app", () => {
  it("gives the newest version and says how to install it", async () => {
    on(ANDROID);
    shopWith(APP);

    renderApp("/app");

    expect(await screen.findByRole("heading", { level: 1, name: "Get the app" })).toBeVisible();
    const link = await download();
    expect(link).toHaveAttribute("href", "/downloads/cartmandu-7.apk");
    expect(link).toHaveAttribute("download");
    expect(screen.getByText(/Allow from this source/)).toBeVisible();
    // They are on their phone already.
    expect(screen.queryByText(/on your Android phone/)).not.toBeInTheDocument();
  });

  it("tells people at a computer to open it on their phone", async () => {
    shopWith(APP);

    renderApp("/app");

    expect(await download()).toBeVisible();
    expect(screen.getByText(/on your Android phone/)).toHaveTextContent("localhost:3000/app");
  });

  it("sends iPhone owners to the shop instead of a file they can't open", async () => {
    on(IPHONE);
    const { requests } = shopWith(APP);

    renderApp("/app");

    expect(await screen.findByText(/is for Android phones/)).toBeVisible();
    expect(screen.getByRole("link", { name: "Go to the shop" })).toHaveAttribute("href", "/");
    expect(screen.queryByRole("link", { name: "Download for Android" })).not.toBeInTheDocument();
    expect(requests.some((r) => r.method === "HEAD")).toBe(false);
  });

  it.each([
    // A developer's computer answers every address with the shop's page.
    [
      "a page lies in its place",
      () => new Response("<html>", { headers: { "Content-Type": "text/html" } }),
    ],
    ["it is missing", () => new Response(null, { status: 404 })],
  ])("offers no download when %s", async (_, file) => {
    shopWith(file);

    renderApp("/app");

    expect(await screen.findByRole("alert")).toHaveTextContent("can't be downloaded right now");
    expect(screen.queryByRole("link", { name: "Download for Android" })).not.toBeInTheDocument();
  });

  it("can try again when the shop doesn't answer", async () => {
    let awake = false;
    mockApi({
      "GET /api/v1/site/policies": () =>
        awake ? json({ app_newest_version: 7 }) : problem(503, "unavailable"),
      "HEAD /downloads/cartmandu-7.apk": APP,
    });
    renderApp("/app");
    const again = await screen.findByRole("button", { name: "Try again" });

    awake = true;
    await userEvent.click(again);

    expect(await download()).toBeVisible();
  });

  it("is linked from the footer", () => {
    shopWith(APP);

    renderApp("/products");

    const footer = screen.getByRole("navigation", { name: "More of Cartmandu" });
    expect(within(footer).getByRole("link", { name: "Get the app" })).toHaveAttribute(
      "href",
      "/app",
    );
  });

  it("speaks Nepali too", async () => {
    await i18n.changeLanguage("ne");
    shopWith(APP);

    renderApp("/app");

    expect(await screen.findByRole("link", { name: "Android को लागि डाउनलोड" })).toBeVisible();
  });
});
