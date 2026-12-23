import { devanagari, formatBS } from "./bikramSambat";

/** `bs`: also show the Bikram Sambat date (roadmap N1): after the AD date in English, first in
 * Nepali. Outside the BS table only the AD date is shown. */
export interface DateOptions {
  bs?: boolean;
}

const isNe = (language: string) => language.startsWith("ne");

/** Chrome ships no Nepali dates and would print English names ("२२ Dec"), so they are written here,
 *  as a browser that knows Nepali writes them: "डिसेम्बर २२, मङ्गल". */
const MONTHS_NE = [
  "जनवरी",
  "फेब्रुअरी",
  "मार्च",
  "अप्रिल",
  "मे",
  "जुन",
  "जुलाई",
  "अगस्ट",
  "सेप्टेम्बर",
  "अक्टोबर",
  "नोभेम्बर",
  "डिसेम्बर",
];
const DAYS_NE = ["आइत", "सोम", "मङ्गल", "बुध", "बिहि", "शुक्र", "शनि"];
const dayNe = (date: Date) => `${MONTHS_NE[date.getMonth()]} ${devanagari(date.getDate())}`;

const DAY_EN = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
});

/** Format an ISO calendar date from the API (already a Kathmandu date) as e.g. "Sat, 13 Dec". */
export function formatDay(
  isoDate: string,
  language: string = "en",
  options: DateOptions = {},
): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  // Build the date at local noon so no timezone shift can move it to another day.
  const date = new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1, 12);
  const ad = isNe(language) ? `${dayNe(date)}, ${DAYS_NE[date.getDay()]}` : DAY_EN.format(date);
  const bs = options.bs ? formatBS(date, language) : null;
  if (!bs) return ad;
  return isNe(language) ? `${bs} (${ad})` : `${ad} (${bs})`;
}

const KATHMANDU_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kathmandu" });
const TIME_NE = new Intl.DateTimeFormat("en-GB-u-nu-deva", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Kathmandu",
});

const TIME_EN = new Intl.DateTimeFormat("en-GB", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Kathmandu",
});

/** A UTC timestamp's Kathmandu calendar day as "YYYY-MM-DD", for grouping a list by day. */
export function kathmanduIsoDay(timestamp: string | Date): string {
  return KATHMANDU_DAY.format(typeof timestamp === "string" ? new Date(timestamp) : timestamp);
}

const DAY_MS = 86_400_000;

/** Kathmandu's calendar day `days` from now as "YYYY-MM-DD", so text order is date order. */
export function kathmanduDayFromNow(days: number): string {
  return kathmanduIsoDay(new Date(Date.now() + days * DAY_MS));
}

/** A UTC timestamp's Kathmandu time of day, e.g. "20:15". */
export function formatTime(isoTimestamp: string, language: string = "en"): string {
  return (isNe(language) ? TIME_NE : TIME_EN).format(new Date(isoTimestamp));
}

/** The Kathmandu calendar day of a timestamp, as a local-noon Date. */
function kathmanduDay(timestamp: Date): Date {
  const [y, m, d] = KATHMANDU_DAY.format(timestamp).split("-").map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1, 12);
}

const DATE_TIME_EN = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Kathmandu",
});

/** Format a UTC timestamp from the API in Kathmandu time (AGENTS.md 8.5), e.g. "7 Dec, 20:15". */
export function formatDateTime(
  isoTimestamp: string,
  language: string = "en",
  options: DateOptions = {},
): string {
  const at = new Date(isoTimestamp);
  const ad = isNe(language)
    ? `${dayNe(kathmanduDay(at))}, ${TIME_NE.format(at)}`
    : DATE_TIME_EN.format(at);
  const bs = options.bs ? formatBS(kathmanduDay(at), language) : null;
  if (!bs) return ad;
  return isNe(language) ? `${bs}, ${TIME_NE.format(at)}` : `${ad} (${bs})`;
}

const DATE_EN = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Kathmandu",
});

/** A UTC timestamp's Kathmandu calendar date, e.g. "7 Dec 2026". */
export function formatDate(isoTimestamp: string, language: string = "en"): string {
  const at = new Date(isoTimestamp);
  if (!isNe(language)) return DATE_EN.format(at);
  const day = kathmanduDay(at);
  return `${devanagari(day.getFullYear())} ${dayNe(day)}`;
}
