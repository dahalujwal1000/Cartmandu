/**
 * Bikram Sambat (BS) dates for display (Nepal marketplace roadmap N1).
 *
 * BS month lengths are set each year by the calendar committee and cannot be computed, so they
 * come from a table: BS 2070 to 2090, cross-checked between two open tables
 * (nepali-date-converter, MIT; bikram-sambat, Apache-2.0), which agree on every month.
 * Dates outside the table give null, and callers then show the AD date only.
 */

/** Days in each month (Baisakh..Chaitra), one row per year from FIRST_YEAR. */
const MONTH_DAYS: readonly (readonly number[])[] = [
  [31, 31, 31, 32, 31, 31, 29, 30, 30, 29, 30, 30], // 2070
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], // 2071
  [31, 32, 31, 32, 31, 30, 30, 29, 30, 29, 30, 30], // 2072
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31], // 2073
  [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30], // 2074
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], // 2075
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30], // 2076
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31], // 2077
  [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30], // 2078
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], // 2079
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30], // 2080
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31], // 2081
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], // 2082
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], // 2083
  [31, 31, 32, 31, 31, 30, 30, 30, 29, 30, 30, 30], // 2084
  [31, 32, 31, 32, 30, 31, 30, 30, 29, 30, 30, 30], // 2085
  [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30], // 2086
  [31, 31, 32, 31, 31, 31, 30, 30, 29, 30, 30, 30], // 2087
  [30, 31, 32, 32, 30, 31, 30, 30, 29, 30, 30, 30], // 2088
  [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30], // 2089
  [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30], // 2090
];
const FIRST_YEAR = 2070;
/** 1 Baisakh 2070 BS, as a local calendar day. */
const ANCHOR = { year: 2013, month: 4, day: 14 };
const MS_PER_DAY = 86_400_000;

const MONTHS_EN = [
  "Baisakh",
  "Jestha",
  "Asar",
  "Shrawan",
  "Bhadra",
  "Ashwin",
  "Kartik",
  "Mangsir",
  "Poush",
  "Magh",
  "Falgun",
  "Chaitra",
];
const MONTHS_NE = [
  "बैशाख",
  "जेठ",
  "असार",
  "साउन",
  "भदौ",
  "असोज",
  "कात्तिक",
  "मंसिर",
  "पुस",
  "माघ",
  "फागुन",
  "चैत",
];

export interface BSDate {
  year: number;
  /** 1 = Baisakh ... 12 = Chaitra */
  month: number;
  day: number;
}

/** Whole local calendar days from the anchor; immune to the hour and to DST. */
function daysSinceAnchor(date: Date): number {
  const day = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((day - Date.UTC(ANCHOR.year, ANCHOR.month - 1, ANCHOR.day)) / MS_PER_DAY);
}

export function toBS(date: Date): BSDate | null {
  let days = daysSinceAnchor(date);
  if (days < 0) return null;
  for (let y = 0; y < MONTH_DAYS.length; y++) {
    const months = MONTH_DAYS[y]!;
    for (let m = 0; m < 12; m++) {
      const length = months[m]!;
      if (days < length) return { year: FIRST_YEAR + y, month: m + 1, day: days + 1 };
      days -= length;
    }
  }
  return null;
}

/** A whole number in Nepali digits, without grouping: a day or a year. */
export function devanagari(n: number): string {
  return String(n).replace(/[0-9]/g, (d) => String.fromCharCode(0x0966 + Number(d)));
}

/** "1 Baisakh 2083 BS" in English, "१ बैशाख २०८३" in Nepali; null outside the table. */
export function formatBS(date: Date, language: string): string | null {
  const bs = toBS(date);
  if (!bs) return null;
  if (language === "ne") {
    return `${devanagari(bs.day)} ${MONTHS_NE[bs.month - 1]} ${devanagari(bs.year)}`;
  }
  return `${bs.day} ${MONTHS_EN[bs.month - 1]} ${bs.year} BS`;
}
