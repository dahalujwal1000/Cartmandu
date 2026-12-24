import type { TFunction } from "i18next";

const WORDS: Record<string, string | undefined> = {
  buyer: "orders.after.reason",
  seller: "orders.sellerReasons",
  system: "orders.reasons",
};

/** A reason from the order's history in words. The system and the forms send codes; what a person
 * wrote themselves is shown as written. */
export function reasonText(reason: string, by: string, t: TFunction): string {
  if (by === "rider") return riderReason(reason, t);
  const words = WORDS[by];
  return words ? t(`${words}.${reason}`, { defaultValue: reason }) : reason;
}

/** "not_home" or "not_home: what the rider wrote"; after "problem_found" comes what the buyer
 * found in the parcel, as a code (ADR 0044). */
function riderReason(reason: string, t: TFunction): string {
  const [code = "", ...rest] = reason.split(":");
  const why = t(`orders.riderReasons.${code}`, { defaultValue: "" });
  if (!why) return reason;
  const detail = rest.join(":").trim();
  return detail ? `${why}: ${t(`orders.after.reason.${detail}`, { defaultValue: detail })}` : why;
}
