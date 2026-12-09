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

export function formatDay(isoDate: string, language: string = "en"): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  // Build the date at local noon so no timezone shift can move it to another day.
  const date = new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1, 12);
  return FORMATTERS[language.startsWith("ne") ? "ne" : "en"].format(date);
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
export function formatDateTime(isoTimestamp: string, language: string = "en"): string {
  return DATE_TIME[language.startsWith("ne") ? "ne" : "en"].format(new Date(isoTimestamp));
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
