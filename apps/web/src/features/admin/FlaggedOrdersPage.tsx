import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

import type { FlaggedOrder } from "../../api/client";
import { formatNpr } from "../../lib/money";
import { useCloseFailedDelivery, useFlaggedOrders } from "./api";
import { CaseFacts } from "./CaseFacts";
import { adminErrorKey } from "./errors";
import { REASON_MIN, ReasonField } from "./ReasonField";

/** Failed deliveries an admin may close, and high-risk orders still on their way. */
export function FlaggedOrdersPage() {
  const { t } = useTranslation();
  const flagged = useFlaggedOrders();
  const items = flagged.data?.pages.flatMap((page) => page.items) ?? [];
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <div className="space-y-5">
      <h1 className="text-[1.85rem] leading-tight font-semibold sm:text-4xl">
        {t("admin.flagged.title")}
      </h1>
      <p className="max-w-[65ch] text-pretty text-stone-700">{t("admin.flagged.intro")}</p>
      {notice && (
        <p role="status" className="rounded-xl bg-juniper-50 px-4 py-3 text-juniper-800">
          {notice}
        </p>
      )}
      {flagged.isPending ? (
        <div aria-busy="true" className="h-56 animate-pulse rounded-xl bg-stone-200">
          <p className="sr-only">{t("common.loading")}</p>
        </div>
      ) : flagged.isError ? (
        <p role="alert" className="text-red-700">
          {t(adminErrorKey(flagged.error))}
        </p>
      ) : items.length === 0 ? (
        <p className="surface px-6 py-10 text-center text-stone-600">{t("admin.flagged.empty")}</p>
      ) : (
        <ul className="space-y-4">
          {items.map((item) => (
            <li key={item.id} className="surface space-y-4 p-4 sm:p-5">
              <ul className="flex flex-wrap gap-2" aria-label={t("admin.flagged.flagsLabel")}>
                {item.flags.map((flag) => (
                  <li
                    key={flag}
                    className="rounded-full bg-stone-200 px-3 py-1 text-sm font-medium text-stone-800"
                  >
                    {t(`admin.flagged.flags.${flag}`)}
                  </li>
                ))}
              </ul>
              {item.risk_reasons.length > 0 && (
                <p className="text-sm text-stone-700">
                  <span className="font-medium">{t("admin.flagged.riskReasons")}:</span>{" "}
                  {item.risk_reasons.map((code) => t(`risk.reasons.${code}`)).join(" · ")}
                </p>
              )}
              <CaseFacts order={item} />
              {item.close_action ? (
                <Close item={item} onDone={setNotice} />
              ) : (
                <p className="border-t border-stone-100 pt-4 text-sm text-pretty text-stone-600">
                  {t("admin.flagged.watchOnly")}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
      {flagged.hasNextPage && (
        <button
          type="button"
          disabled={flagged.isFetchingNextPage}
          onClick={() => void flagged.fetchNextPage()}
          className="btn-secondary max-sm:w-full"
        >
          {t("admin.showMore")}
        </button>
      )}
    </div>
  );
}

function Close({ item, onDone }: { item: FlaggedOrder; onDone: (notice: string) => void }) {
  const { t, i18n } = useTranslation();
  const close = useCloseFailedDelivery();
  const [key] = useState(() => crypto.randomUUID());
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [tooShort, setTooShort] = useState(false);
  const refund = item.close_action === "refund";
  const amount = formatNpr(item.held_paisa, i18n.language);
  const outOfAttempts = item.flags.includes("out_of_attempts");

  function submit(event: FormEvent) {
    event.preventDefault();
    if (reason.trim().length < REASON_MIN) {
      setTooShort(true);
      return;
    }
    close.mutate(
      { orderId: item.id, key, reason: reason.trim() },
      {
        onSuccess: () =>
          onDone(
            refund
              ? t("admin.flagged.refunded", { number: item.number, amount })
              : t("admin.flagged.cancelled", { number: item.number }),
          ),
      },
    );
  }

  return (
    <div className="space-y-3 border-t border-stone-100 pt-4">
      <p className="text-sm text-pretty text-stone-700">
        {outOfAttempts ? t("admin.flagged.outOfAttempts") : t("admin.flagged.sellerCanRetry")}
      </p>
      {open ? (
        <form onSubmit={submit} noValidate className="space-y-3 rounded-xl bg-stone-50 p-4">
          <p className="text-pretty text-stone-800">
            {refund ? t("admin.flagged.refundBody", { amount }) : t("admin.flagged.cancelBody")}
          </p>
          <ReasonField
            label={t("admin.flagged.reason")}
            hint={t("admin.flagged.reasonHint")}
            value={reason}
            invalid={tooShort}
            onChange={(value) => {
              setReason(value);
              setTooShort(false);
            }}
          />
          {close.isError && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-800">
              {t(adminErrorKey(close.error))}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={close.isPending} className="btn-primary max-sm:w-full">
              {close.isPending
                ? t("admin.saving")
                : refund
                  ? t("admin.flagged.confirmRefund", { amount })
                  : t("admin.flagged.confirmCancel")}
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                close.reset();
              }}
              className="btn-secondary max-sm:w-full"
            >
              {t("admin.cancel")}
            </button>
          </div>
        </form>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className="btn-secondary max-sm:w-full">
          {refund ? t("admin.flagged.closeRefund") : t("admin.flagged.closeCancel")}
          <span className="sr-only"> {t("orders.number", { number: item.number })}</span>
        </button>
      )}
    </div>
  );
}
