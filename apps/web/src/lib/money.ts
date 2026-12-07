/**
 * Money arrives from the API as integer paisa (1 NPR = 100 paisa) and is only formatted here.
 * Nepal groups digits the South Asian way (1,25,000). Nepali mode uses Devanagari digits.
 */
const FORMATTERS = {
  en: new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }),
  ne: new Intl.NumberFormat("ne-NP", { maximumFractionDigits: 2, numberingSystem: "deva" }),
};

export function formatNpr(paisa: number, language: string = "en"): string {
  const lang = language.startsWith("ne") ? "ne" : "en";
  const amount = FORMATTERS[lang].format(paisa / 100);
  return lang === "ne" ? `रु. ${amount}` : `Rs. ${amount}`;
}

/** Percentage saved against the listed MRP, rounded down; null when there is no saving. */
export function discountPercent(pricePaisa: number, mrpPaisa: number | null | undefined) {
  if (!mrpPaisa || pricePaisa >= mrpPaisa) return null;
  return Math.floor(((mrpPaisa - pricePaisa) / mrpPaisa) * 100);
}
