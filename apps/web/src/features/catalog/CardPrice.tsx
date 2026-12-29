import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { formatNpr } from "../../lib/money";

/** From this percentage on a saving is worth the red label; less is said in plain words. */
const RED_LABEL_FROM = 10;

interface Before {
  paisa: number;
  /** "MRP"; a seller's own usual price needs no name. */
  label?: string;
  percent: number;
  saving: ReactNode;
}

/** What one costs with delivery near the seller, on every card in the same place and words, and
 *  under it what it cost before. Further away delivery can cost more. */
export function CardPrice({ paisa, before }: { paisa: number; before?: Before }) {
  const { t, i18n } = useTranslation();
  const red = before && before.percent >= RED_LABEL_FROM;
  return (
    <>
      {/* Beside a long price "with local delivery" goes on a line of its own, close under the price. */}
      <p className="flex flex-wrap items-baseline gap-x-1.5">
        <strong className="money text-lg leading-6 font-bold text-stone-900 sm:text-xl sm:leading-7">
          {formatNpr(paisa, i18n.language)}
        </strong>
        <span className="text-xs text-stone-600 max-sm:leading-4">
          {t("catalog.withLocalDelivery")}
        </span>
      </p>
      {before && (
        <p className="mt-0.5 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs text-stone-600">
          <span>
            {before.label} <s className="money">{formatNpr(before.paisa, i18n.language)}</s>
          </span>
          {/* Madder means discount (DESIGN.md), and it sits with the price it explains. */}
          <span
            className={
              red
                ? "rounded bg-madder-50 px-1.5 py-0.5 font-semibold text-madder-700"
                : "font-medium text-stone-700"
            }
          >
            {before.saving}
          </span>
        </p>
      )}
    </>
  );
}
