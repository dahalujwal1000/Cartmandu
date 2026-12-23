import { useTranslation } from "react-i18next";

import { EmptyState } from "../../components/Panel";
import type { PayoutEntry, SellerPayouts } from "../../api/client";
import { formatDateTime, formatDay } from "../../lib/dates";
import { formatNpr, formatNumber } from "../../lib/money";
import { useDownloadStatement, usePayouts } from "./api";
import { sellerErrorKey } from "./errors";
import { PayoutHolds } from "./PayoutHolds";

/** What a seller can be paid now, what a buyer may still get back, and what is held until
 *  delivery. Everything here is read from the escrow ledger; the demo makes no bank transfers. */
export function PayoutsPage() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const payouts = usePayouts();
  const summary = payouts.data?.pages[0];
  const entries = payouts.data?.pages.flatMap((page) => page.entries) ?? [];

  return (
    <div className="space-y-5">
      <h1 className="page-title">{t("seller.payouts.title")}</h1>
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
          <div className="grid items-start gap-4 lg:grid-cols-[3fr_2fr]">
            <div className="space-y-4 max-lg:contents">
              <div className="surface space-y-4 p-4 sm:p-5">
                <dl className="space-y-1">
                  <dt className="text-stone-600">{t("seller.payouts.ready")}</dt>
                  <dd className="money text-3xl font-bold text-stone-900">
                    {signed(summary!.ready_paisa, lang)}
                  </dd>
                  <dd className="text-sm text-stone-600">{t("seller.payouts.readyBody")}</dd>
                </dl>
                <Sum payouts={summary!} />
              </div>
              <p className="max-w-[65ch] text-sm text-pretty text-stone-600 max-lg:order-last">
                {t("seller.payouts.note")}
              </p>
            </div>
            <PayoutHolds payouts={summary!} />
          </div>
          <section aria-labelledby="payout-history" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <h2 id="payout-history" className="panel-title">
                {t("seller.payouts.history")}
              </h2>
              {entries.length > 0 && <Download />}
            </div>
            {entries.length === 0 ? (
              <EmptyState title={t("seller.payouts.empty")} />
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

/** The lines that make the amount above: released, less what went back, less what may go back. */
function Sum({ payouts }: { payouts: SellerPayouts }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;

  return (
    <section aria-labelledby="payout-sum" className="space-y-1 text-[0.95rem]">
      <h2 id="payout-sum" className="text-sm font-semibold text-stone-700">
        {t("seller.payouts.sum")}
      </h2>
      <dl className="divide-y divide-stone-100 border-y border-stone-100">
        <Row label={t("seller.payouts.released")} paisa={payouts.released_paisa} />
        {payouts.clawed_back_paisa > 0 && (
          <Row label={t("seller.payouts.clawedBack")} paisa={-payouts.clawed_back_paisa} />
        )}
        {payouts.on_hold_paisa > 0 && (
          <Row label={t("seller.payouts.onHold")} paisa={-payouts.on_hold_paisa} />
        )}
      </dl>
      <p className="pt-1 text-sm text-pretty text-stone-600">
        {t("seller.payouts.commission", {
          percent: formatNumber(payouts.commission_bps / 100, lang),
          amount: formatNpr(payouts.commission_paisa, lang),
        })}
      </p>
    </section>
  );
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

/** Every line of the history, also those behind "Show more", as a file for the shop's books. */
function Download() {
  const { t } = useTranslation();
  const download = useDownloadStatement();

  return (
    <>
      <button
        type="button"
        disabled={download.isPending}
        onClick={() => download.mutate()}
        className="btn-secondary"
      >
        {t(download.isPending ? "seller.payouts.downloading" : "seller.payouts.download")}
      </button>
      {download.isError && (
        <p role="alert" className="basis-full text-red-700">
          {t(sellerErrorKey(download.error))}
        </p>
      )}
    </>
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
        {entry.on_hold && (
          <p className="text-sm font-medium text-brass-900">
            {entry.free_on
              ? t("seller.payouts.onHoldUntil", { date: formatDay(entry.free_on, lang) })
              : t(`seller.payouts.holdReasons.${entry.on_hold}`)}
          </p>
        )}
      </div>
      <p className="money text-[1.0625rem] font-bold text-stone-900">
        {signed(entry.net_paisa, lang)}
      </p>
    </li>
  );
}
