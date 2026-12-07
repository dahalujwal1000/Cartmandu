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
