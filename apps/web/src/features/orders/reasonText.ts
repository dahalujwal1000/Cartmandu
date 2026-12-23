import type { TFunction } from "i18next";

const WORDS: Record<string, string | undefined> = {
  buyer: "orders.after.reason",
  seller: "orders.sellerReasons",
  system: "orders.reasons",
};

/** A reason from the order's history in words. The system and the forms send codes; what a person
 * wrote themselves is shown as written. */
export function reasonText(reason: string, by: string, t: TFunction): string {
  const words = WORDS[by];
  return words ? t(`${words}.${reason}`, { defaultValue: reason }) : reason;
}
