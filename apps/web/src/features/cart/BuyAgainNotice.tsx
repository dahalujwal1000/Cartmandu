import { useTranslation } from "react-i18next";
import { useLocation } from "react-router-dom";

import type { BuyAgainNoticeState } from "../orders/BuyAgainButton";

/** After buy again (N2): what was added, and each item that could not come back and why. */
export function BuyAgainNotice() {
  const { t, i18n } = useTranslation();
  const state = useLocation().state as { buyAgain?: BuyAgainNoticeState } | null;
  const notice = state?.buyAgain;
  if (!notice) return null;
  return (
    <section
      role="status"
      aria-label={t("orders.buyAgain.button")}
      className="surface space-y-2 p-4 text-sm text-stone-800"
    >
      <p className="font-semibold">
        {t("orders.buyAgain.added", { count: notice.added, number: notice.number })}
      </p>
      {notice.unavailable.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-5 text-stone-700">
          {notice.unavailable.map((miss) => (
            <li key={miss.product_slug}>
              {i18n.language === "ne" && miss.name_ne ? miss.name_ne : miss.name_en}:{" "}
              {t(`orders.buyAgain.reasons.${miss.reason}`)}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
