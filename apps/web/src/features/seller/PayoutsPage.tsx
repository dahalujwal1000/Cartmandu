import { useTranslation } from "react-i18next";

import type { PayoutEntry } from "../../api/client";
import { formatDateTime } from "../../lib/dates";
import { formatNpr, formatNumber } from "../../lib/money";
import { usePayouts } from "./api";
import { sellerErrorKey } from "./errors";

/** Money released to the seller, held for undelivered orders, and taken back for returns.
 *  Everything here is read from the escrow ledger; the demo makes no bank transfers. */
export function PayoutsPage() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const payouts = usePayouts();
  const summary = payouts.data?.pages[0];
  const entries = payouts.data?.pages.flatMap((page) => page.entries) ?? [];
  const percent = summary ? formatNumber(summary.commission_bps / 100, lang) : "";

  return (
    <div className="space-y-5">
      <h1 className="text-[1.85rem] leading-tight font-semibold sm:text-4xl">
        {t("seller.payouts.title")}
      </h1>
      {payouts.isPending ? (
        <div aria-busy="true" className="h-40 animate-pulse rounded-xl bg-stone-200">
          <p className="sr-only">{t("common.loading")}</p>
        </div>
      ) : payouts.isError ? (
        <p role="alert" className="text-red-700">
          {t(sellerErrorKey(payouts.error))}
        </p>
      ) : (
        <>
          <div className="grid items-start gap-4 md:grid-cols-[3fr_2fr]">
            <div className="surface space-y-3 p-4 sm:p-5">
              <dl>
                <dt className="text-stone-600">{t("seller.payouts.balance")}</dt>
                <dd className="money font-display text-3xl font-semibold text-stone-900">
                  {formatNpr(summary!.balance_paisa, lang)}
                </dd>
              </dl>
              <dl className="divide-y divide-stone-100 border-t border-stone-100 text-[0.95rem]">
                <Row label={t("seller.payouts.released")} paisa={summary!.released_paisa} />
                {summary!.clawed_back_paisa > 0 && (
                  <Row label={t("seller.payouts.clawedBack")} paisa={-summary!.clawed_back_paisa} />
                )}
                <Row
                  label={t("seller.payouts.commission", { percent })}
                  paisa={summary!.commission_paisa}
                />
              </dl>
            </div>
            {/* Brass: money Cartmandu is holding for buyers until delivery. */}
            <dl className="space-y-1 rounded-xl bg-brass-50 p-4 text-brass-900 sm:p-5">
              <dt className="font-medium">{t("seller.payouts.held")}</dt>
              <dd className="money font-display text-2xl font-semibold">
                {formatNpr(summary!.held_paisa, lang)}
              </dd>
              <dd className="text-sm text-pretty">{t("seller.payouts.heldBody")}</dd>
            </dl>
          </div>
          <p className="max-w-[65ch] text-sm text-pretty text-stone-600">
            {t("seller.payouts.note", { percent })}
          </p>
          <section aria-labelledby="payout-history" className="space-y-3">
            <h2 id="payout-history" className="text-xl font-semibold">
              {t("seller.payouts.history")}
            </h2>
            {entries.length === 0 ? (
              <p className="surface px-6 py-10 text-center text-stone-600">
                {t("seller.payouts.empty")}
              </p>
            ) : (
              <ul className="surface divide-y divide-stone-100">
                {entries.map((entry) => (
                  <EntryRow key={`${entry.at}-${entry.order_id}`} entry={entry} />
                ))}
              </ul>
            )}
            {payouts.hasNextPage && (
              <button
                type="button"
                disabled={payouts.isFetchingNextPage}
                onClick={() => void payouts.fetchNextPage()}
                className="btn-secondary max-sm:w-full"
              >
                {t("seller.payouts.showMore")}
              </button>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function signed(paisa: number, lang: string) {
  return paisa < 0 ? `−${formatNpr(-paisa, lang)}` : formatNpr(paisa, lang);
}

function Row({ label, paisa }: { label: string; paisa: number }) {
  const { i18n } = useTranslation();
  return (
    <div className="flex items-baseline justify-between gap-3 py-2">
      <dt className="text-stone-700">{label}</dt>
      <dd className="money font-medium text-stone-900">{signed(paisa, i18n.language)}</dd>
    </div>
  );
}

function EntryRow({ entry }: { entry: PayoutEntry }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;

  return (
    <li className="flex items-start justify-between gap-4 p-4 sm:px-5">
      <div className="min-w-0 space-y-0.5">
        <p className="font-semibold text-stone-900">{t(`seller.payouts.kinds.${entry.kind}`)}</p>
        <p className="text-sm text-stone-600">
          {t("orders.number", { number: entry.order_number })} · {formatDateTime(entry.at, lang)}
        </p>
        <p className="text-sm text-stone-600">
          {t("seller.payouts.breakdown", {
            gross: formatNpr(Math.abs(entry.gross_paisa), lang),
            commission: formatNpr(Math.abs(entry.commission_paisa), lang),
          })}
        </p>
      </div>
      <p className="money font-display text-lg font-semibold text-stone-900">
        {signed(entry.net_paisa, lang)}
      </p>
    </li>
  );
}
