import { describe, expect, it } from "vitest";

import { formatBS, toBS } from "../lib/bikramSambat";
import { formatDate, formatDateTime, formatDay } from "../lib/dates";

/** Noon local time avoids any timezone edge in the test machine. */
const ad = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12);

describe("Bikram Sambat conversion", () => {
  it.each([
    // Nepali New Year (1 Baisakh), widely published
    [ad(2013, 4, 14), { year: 2070, month: 1, day: 1 }],
    [ad(2023, 4, 14), { year: 2080, month: 1, day: 1 }],
    [ad(2024, 4, 13), { year: 2081, month: 1, day: 1 }],
    [ad(2025, 4, 14), { year: 2082, month: 1, day: 1 }],
    [ad(2026, 4, 14), { year: 2083, month: 1, day: 1 }],
  ])("%s is %o", (date, bs) => {
    expect(toBS(date)).toEqual(bs);
  });

  it("rolls over at the end of a 32-day month and at Chaitra's end", () => {
    // 2082 Asar has 32 days in both source tables: 2082-03-32, then 1 Shrawan.
    expect(toBS(ad(2025, 7, 16))).toEqual({ year: 2082, month: 3, day: 32 });
    expect(toBS(ad(2025, 7, 17))).toEqual({ year: 2082, month: 4, day: 1 });
    // The day before 1 Baisakh 2083 is the last day of Chaitra 2082.
    expect(toBS(ad(2026, 4, 13))).toMatchObject({ year: 2082, month: 12 });
  });

  it("returns null outside the table (before 2070 or after 2090 BS)", () => {
    expect(toBS(ad(2013, 4, 13))).toBeNull();
    expect(toBS(ad(2040, 1, 1))).toBeNull();
  });

  it("formats in English and in Nepali with Devanagari digits", () => {
    expect(formatBS(ad(2026, 4, 14), "en")).toBe("1 Baisakh 2083 BS");
    expect(formatBS(ad(2026, 12, 10), "ne")).toBe("२४ मंसिर २०८३");
    expect(formatBS(ad(2040, 1, 1), "en")).toBeNull();
  });
});

describe("dates with the BS option", () => {
  it("adds the BS date after the AD day in English and leads with it in Nepali", () => {
    expect(formatDay("2026-04-14", "en", { bs: true })).toBe("Tue 14 Apr (1 Baisakh 2083 BS)");
    expect(formatDay("2026-04-14", "ne", { bs: true })).toMatch(/^१ बैशाख २०८३ \(.+\)$/);
    expect(formatDay("2026-04-14", "en")).toBe("Tue 14 Apr");
  });

  it("writes the AD date in Nepali too, even where the browser cannot", () => {
    // 20:00 UTC on 31 December is 01:45 on 1 January in Kathmandu.
    expect(formatDay("2026-12-22", "ne")).toBe("डिसेम्बर २२, मङ्गल");
    expect(formatDate("2026-12-31T20:00:00Z", "ne")).toBe("२०२७ जनवरी १");
    expect(formatDateTime("2026-12-31T20:00:00Z", "ne")).toBe("जनवरी १, १:४५");
  });

  it("uses the Kathmandu calendar day of a timestamp", () => {
    // 19:00 UTC on 13 April is 00:45 on 14 April in Kathmandu: already 1 Baisakh.
    expect(formatDateTime("2026-04-13T19:00:00Z", "en", { bs: true })).toBe(
      "14 Apr, 0:45 (1 Baisakh 2083 BS)",
    );
    expect(formatDateTime("2026-04-13T19:00:00Z", "ne", { bs: true })).toMatch(
      /^१ बैशाख २०८३, ०:४५$/,
    );
  });

  it("falls back to AD alone outside the table", () => {
    expect(formatDay("2040-01-01", "en", { bs: true })).toBe("Sun 1 Jan");
  });
});
