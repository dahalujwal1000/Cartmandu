import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { buying, categories, fetchNextPages, mine } from "../app/laterPages";

const PHOTOS_TIME_MS = 5000;

describe("the pages a shopper opens next", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(categories, "fetch").mockResolvedValue({} as never);
    vi.spyOn(mine, "fetch").mockResolvedValue({} as never);
    vi.spyOn(buying, "fetch").mockRejectedValue(new Error("offline"));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("are fetched in advance, after the photos of the first page", async () => {
    fetchNextPages();
    await vi.advanceTimersByTimeAsync(PHOTOS_TIME_MS - 1);
    expect(mine.fetch).not.toHaveBeenCalled();

    await vi.runAllTimersAsync();

    expect(mine.fetch).toHaveBeenCalledTimes(1);
    expect(buying.fetch).toHaveBeenCalledTimes(1);
    expect(categories.fetch).toHaveBeenCalledTimes(1);
  });

  it("wait for the tap of people who save data", async () => {
    vi.stubGlobal("navigator", { connection: { saveData: true } });

    fetchNextPages();
    await vi.runAllTimersAsync();

    expect(mine.fetch).not.toHaveBeenCalled();
  });
});
