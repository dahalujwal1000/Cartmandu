import { useTranslation } from "react-i18next";

import { formatDateTime } from "../../lib/dates";
import { formatNpr } from "../../lib/money";
import { useRiderCash } from "./api";

/** Cash in hand on the rider's home (Nepal roadmap N6). */
export function RiderCashCard() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const cash = useRiderCash();
  const c = cash.data;
  return (
    <section
      aria-labelledby="rider-cash-heading"
      className={`surface space-y-1 p-4 sm:p-5 ${c?.over_limit ? "border-amber-500" : ""}`}
    >
      <h2
        id="rider-cash-heading"
        className="font-sans text-sm font-semibold tracking-normal text-stone-600"
      >
        {t("rider.cash.heading")}
      </h2>
      {cash.isPending && (
        <p role="status" className="py-3 text-stone-600">
          {t("common.loading")}
        </p>
      )}
      {cash.isError && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p role="alert" className="text-sm font-medium text-amber-900">
            {c
              ? t("rider.cash.stale", {
                  time: formatDateTime(new Date(cash.dataUpdatedAt).toISOString(), lang),
                })
              : t("rider.cash.unavailable")}
          </p>
          <button
            type="button"
            className="btn-secondary min-h-12"
            onClick={() => void cash.refetch()}
            disabled={cash.isFetching}
          >
            {t("common.retry")}
          </button>
        </div>
      )}
      {c && (
        <>
          <p className="money text-xl font-semibold">{formatNpr(c.cash_in_hand_paisa, lang)}</p>
          <p className="text-sm text-stone-600">
            {t("rider.cash.breakdown", {
              collected: formatNpr(c.collected_paisa, lang),
              handed: formatNpr(c.handed_over_paisa, lang),
            })}
          </p>
          {c.over_limit && (
            <p
              role="alert"
              className="rounded-lg bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900"
            >
              {t("rider.cash.overLimit", { limit: formatNpr(2_000_000, lang) })}
            </p>
          )}
        </>
      )}{" "}
    </section>
  );
}
