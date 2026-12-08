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

const COUNT_FORMATTERS = {
  en: new Intl.NumberFormat("en-IN"),
  ne: new Intl.NumberFormat("ne-NP", { numberingSystem: "deva" }),
};

/** Plain counts (items, quantities) in the same digits as prices. */
export function formatNumber(value: number, language: string = "en"): string {
  return COUNT_FORMATTERS[language.startsWith("ne") ? "ne" : "en"].format(value);
}

/** Savings smaller than this are noise, not a deal, so they are not shown as a discount. */
export const MIN_DISCOUNT_PERCENT = 5;

/** Percentage saved against the listed MRP, rounded down; null when there is no saving worth
 *  showing (below MIN_DISCOUNT_PERCENT). */
export function discountPercent(pricePaisa: number, mrpPaisa: number | null | undefined) {
  if (!mrpPaisa || pricePaisa >= mrpPaisa) return null;
  const percent = Math.floor(((mrpPaisa - pricePaisa) / mrpPaisa) * 100);
  return percent >= MIN_DISCOUNT_PERCENT ? percent : null;
}
