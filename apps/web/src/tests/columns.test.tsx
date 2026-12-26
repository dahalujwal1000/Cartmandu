import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { fillRows, useColumns, usePageSize } from "../hooks/useColumns";
import { windowOf } from "./windowOf";

afterEach(() => vi.unstubAllGlobals());

describe("useColumns", () => {
  it.each([
    [1024, 4, 4, 4],
    [1279, 4, 4, 4],
    [1280, 5, 4, 5],
    [1535, 5, 4, 5],
    [1536, 6, 5, 5],
    [2560, 6, 5, 5],
  ])("at %i pixels a full page has %i, one beside filters %i, a text page %i", (width, ...want) => {
    windowOf(width);
    const columns = (["page", "filtered", "reading"] as const).map(
      (room) => renderHook(() => useColumns(room)).result.current,
    );
    expect(columns).toEqual(want);
  });
});

describe("fillRows", () => {
  it.each([
    [8, 4, 8],
    [8, 5, 10],
    [8, 6, 12],
    [4, 6, 6],
    [24, 5, 25],
    [24, 6, 24],
  ])("%i products in rows of %i become %i", (count, columns, want) => {
    expect(fillRows(count, columns)).toBe(want);
  });
});

describe("usePageSize", () => {
  it("keeps the size of the first page when the window changes, so a long list stays", () => {
    const resize = windowOf(1920);
    const { result } = renderHook(() => usePageSize(24, "filtered"));
    expect(result.current).toBe(25);
    act(() => resize(1366));
    expect(result.current).toBe(25);
  });
});
