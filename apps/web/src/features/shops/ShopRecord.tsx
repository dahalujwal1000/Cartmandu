import { useTranslation } from "react-i18next";

import type { components } from "../../api/schema";
import { numberLocale } from "../../lib/money";

export type ShopRecord = components["schemas"]["ShopRecord"];
type Share = components["schemas"]["SellerRecord"];

/** Below this a buyer should look twice before choosing the lowest price. */
const WEAK = 0.8;

const REASONS = ["late", "cancelled", "returned", "poorly_rated"] as const;

/** "93% of 48 orders went well". Rounded down: 100% means every order (ADR 0043). */
export function RecordLine({ record, className = "" }: { record: Share; className?: string }) {
  const { t, i18n } = useTranslation();
  const share = record.good / record.orders;
  const percent = new Intl.NumberFormat(numberLocale(i18n.language), { style: "percent" }).format(
    Math.floor(share * 100) / 100,
  );
  return (
    <span className={`${className} ${share < WEAK ? "font-semibold text-amber-900" : ""}`}>
      {t(share < WEAK ? "shops.record.weak" : "shops.record.line", {
        share: percent,
        count: record.orders,
      })}
    </span>
  );
}

/** Why the other orders did not go well: only what happened. */
export function RecordReasons({ record }: { record: ShopRecord }) {
  const { t } = useTranslation();
  const happened = REASONS.filter((reason) => record[reason] > 0);
  if (happened.length === 0) return null;
  return (
    <ul className="list-disc space-y-0.5 pl-5 text-[0.95rem] text-stone-700 marker:text-stone-400">
      {happened.map((reason) => (
        <li key={reason}>{t(`shops.record.${reason}`, { count: record[reason] })}</li>
      ))}
    </ul>
  );
}

export function HowItCounts() {
  const { t } = useTranslation();
  return (
    <details className="text-sm text-stone-600">
      <summary className="cursor-pointer py-3 font-medium text-brand-700">
        {t("shops.record.how")}
      </summary>
      <p className="max-w-prose pb-1">{t("shops.record.rules")}</p>
    </details>
  );
}
