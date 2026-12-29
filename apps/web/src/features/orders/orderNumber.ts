const WHOLE = /^(?:cm)?[\s-]*[0-9०-९]{1,12}[\s-]+[0-9०-९]{1,3}$/i;
const HALF = /^(?:cm)?[\s-]*[0-9०-९]{1,12}[\s-]*$/i;

/** Whether a typed text can be an order number. "half" is the number of the whole purchase, without
 * the last part that each parcel has. The server and the Android app read it the same way
 * (tests/shared/shopRules.json). */
export function orderNumberIs(text: string): "whole" | "half" | "none" {
  const typed = text.trim();
  if (WHOLE.test(typed)) return "whole";
  return HALF.test(typed) ? "half" : "none";
}
