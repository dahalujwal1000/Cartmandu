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

const METRIC_FORMATTERS = {
  en: new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 }),
  ne: new Intl.NumberFormat("ne-NP", { maximumFractionDigits: 3, numberingSystem: "deva" }),
};

/** A model metric such as 0.858, to three decimals, in the reader's digits. */
export function formatMetric(value: number, language: string = "en"): string {
  return METRIC_FORMATTERS[language.startsWith("ne") ? "ne" : "en"].format(value);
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

/** A rupee amount as a person types it ("1,250.50", "1250") in paisa; null if it is not one.
 *  Read digit by digit, never through a float. */
export function parseNpr(text: string): number | null {
  const value = text.trim().replace(/,/g, "");
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(value)) return null;
  const [whole = "0", part = ""] = value.split(".");
  return Number(whole) * 100 + Number(part.padEnd(2, "0"));
}

/** Paisa as a plain amount for an input field: 199950 becomes "1999.50". */
export function nprInput(paisa: number): string {
  const whole = Math.floor(paisa / 100);
  const part = paisa % 100;
  return part ? `${whole}.${String(part).padStart(2, "0")}` : String(whole);
}
