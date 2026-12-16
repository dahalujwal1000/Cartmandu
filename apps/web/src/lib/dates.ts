import { formatBS } from "./bikramSambat";

/** `bs`: also show the Bikram Sambat date (roadmap N1): after the AD date in English, first in
 * Nepali. Outside the BS table only the AD date is shown. */
export interface DateOptions {
  bs?: boolean;
}

const isNe = (language: string) => language.startsWith("ne");

/** Format an ISO calendar date from the API (already a Kathmandu date) as e.g. "Sat, 13 Dec". */
const FORMATTERS = {
  en: new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short" }),
  ne: new Intl.DateTimeFormat("ne-NP", {
    weekday: "short",
    day: "numeric",
    month: "short",
    numberingSystem: "deva",
  }),
};

export function formatDay(
  isoDate: string,
  language: string = "en",
  options: DateOptions = {},
): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  // Build the date at local noon so no timezone shift can move it to another day.
  const date = new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1, 12);
  const ad = FORMATTERS[isNe(language) ? "ne" : "en"].format(date);
  const bs = options.bs ? formatBS(date, language) : null;
  if (!bs) return ad;
  return isNe(language) ? `${bs} (${ad})` : `${ad} (${bs})`;
}

const KATHMANDU_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kathmandu" });
const TIME_NE = new Intl.DateTimeFormat("ne-NP", {
  hour: "numeric",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "Asia/Kathmandu",
  numberingSystem: "deva",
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

/** A UTC timestamp's Kathmandu time of day, e.g. "20:15". */
export function formatTime(isoTimestamp: string, language: string = "en"): string {
  return (isNe(language) ? TIME_NE : TIME_EN).format(new Date(isoTimestamp));
}

/** The Kathmandu calendar day of a timestamp, as a local-noon Date for BS conversion. */
function kathmanduDay(timestamp: Date): Date {
  const [y, m, d] = KATHMANDU_DAY.format(timestamp).split("-").map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1, 12);
}

const DATE_TIME = {
  en: new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kathmandu",
  }),
  ne: new Intl.DateTimeFormat("ne-NP", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kathmandu",
    numberingSystem: "deva",
  }),
};

/** Format a UTC timestamp from the API in Kathmandu time (AGENTS.md 8.5), e.g. "7 Dec, 20:15". */
export function formatDateTime(
  isoTimestamp: string,
  language: string = "en",
  options: DateOptions = {},
): string {
  const at = new Date(isoTimestamp);
  const ad = DATE_TIME[isNe(language) ? "ne" : "en"].format(at);
  const bs = options.bs ? formatBS(kathmanduDay(at), language) : null;
  if (!bs) return ad;
  return isNe(language) ? `${bs}, ${TIME_NE.format(at)}` : `${ad} (${bs})`;
}

const DATE = {
  en: new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kathmandu",
  }),
  ne: new Intl.DateTimeFormat("ne-NP", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kathmandu",
    numberingSystem: "deva",
  }),
};

/** A UTC timestamp's Kathmandu calendar date, e.g. "7 Dec 2026". */
export function formatDate(isoTimestamp: string, language: string = "en"): string {
  return DATE[language.startsWith("ne") ? "ne" : "en"].format(new Date(isoTimestamp));
}
