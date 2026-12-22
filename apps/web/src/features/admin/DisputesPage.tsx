import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

import { EmptyState } from "../../components/Panel";
import type { DisputeCase } from "../../api/client";
import { formatNpr } from "../../lib/money";
import { useDisputes, useResolveDispute } from "./api";
import { CaseFacts } from "./CaseFacts";
import { adminErrorKey } from "./errors";
import { REASON_MIN, ReasonField } from "./ReasonField";

/** Orders in dispute, longest waiting first. Each ends with a refund or a release, never both. */
export function DisputesPage() {
  const { t } = useTranslation();
  const disputes = useDisputes();
  const items = disputes.data?.pages.flatMap((page) => page.items) ?? [];
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <div className="space-y-5">
      <h1 className="page-title">{t("admin.disputes.title")}</h1>
      <p className="page-lead">{t("admin.disputes.intro")}</p>
      {notice && (
        <p role="status" className="rounded-xl bg-juniper-50 px-4 py-3 text-juniper-800">
          {notice}
        </p>
      )}
      {disputes.isPending ? (
        <div aria-busy="true" className="h-56 animate-pulse rounded-xl bg-stone-200">
          <p className="sr-only">{t("common.loading")}</p>
        </div>
      ) : disputes.isError ? (
        <p role="alert" className="text-red-700">
          {t(adminErrorKey(disputes.error))}
        </p>
      ) : items.length === 0 ? (
        <EmptyState title={t("admin.disputes.empty")} />
      ) : (
        <ul className="space-y-4">
          {items.map((item) => (
            <li key={item.id} className="surface space-y-4 p-4 sm:p-5">
              <p className="text-sm font-semibold text-brand-800">
                {t(`admin.disputes.origin.${item.origin}`)}
              </p>
              <CaseFacts order={item} issue={item.issue} />
              <Decision item={item} onDone={setNotice} />
            </li>
          ))}
        </ul>
      )}
      {disputes.hasNextPage && (
        <button
          type="button"
          disabled={disputes.isFetchingNextPage}
          onClick={() => void disputes.fetchNextPage()}
          className="btn-secondary max-sm:w-full"
        >
          {t("admin.showMore")}
        </button>
      )}
    </div>
  );
}

function Decision({ item, onDone }: { item: DisputeCase; onDone: (notice: string) => void }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const resolve = useResolveDispute();
  // One key for this form: a retry after a dropped connection is the same decision.
  const [key] = useState(() => crypto.randomUUID());
  const [outcome, setOutcome] = useState<"refund" | "release" | null>(null);
  const [reason, setReason] = useState("");
  const [cash, setCash] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const needsCash = outcome === "release" && item.cash_at_door_paisa > 0;
  const refund = formatNpr(item.refund_to_buyer_paisa, lang);
  const release = formatNpr(item.release_to_seller_paisa, lang);
  // The seller was paid at delivery: nothing is left to release, so closing moves no money.
  const paidOut = item.release_to_seller_paisa === 0;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!outcome) return setProblem("admin.disputes.chooseOutcome");
    if (reason.trim().length < REASON_MIN) return setProblem("reason");
    if (needsCash && !cash) return setProblem("admin.errors.cashNotConfirmed");
    setProblem(null);
    resolve.mutate(
      { orderId: item.id, key, outcome, reason: reason.trim(), cashCollected: needsCash && cash },
      {
        onSuccess: () =>
          onDone(
            outcome === "refund"
              ? t("admin.disputes.refunded", { number: item.number, amount: refund })
              : paidOut
                ? t("admin.disputes.closed", { number: item.number })
                : t("admin.disputes.released", { number: item.number, amount: release }),
          ),
      },
    );
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-3 border-t border-stone-100 pt-4">
      <fieldset className="space-y-2">
        <legend className="mb-1 font-semibold">{t("admin.disputes.decide")}</legend>
        <Choice
          name={`outcome-${item.id}`}
          checked={outcome === "refund"}
          onChange={() => setOutcome("refund")}
          title={t("admin.disputes.refund", { amount: refund })}
          body={
            item.held_paisa > 0
              ? t("admin.disputes.refundBody", { buyer: item.buyer_name })
              : t("admin.disputes.refundPaidOut", {
                  buyer: item.buyer_name,
                  seller: item.seller_name,
                })
          }
        />
        <Choice
          name={`outcome-${item.id}`}
          checked={outcome === "release"}
          onChange={() => setOutcome("release")}
          title={
            paidOut ? t("admin.disputes.close") : t("admin.disputes.release", { amount: release })
          }
          body={
            paidOut
              ? t("admin.disputes.closeBody", { seller: item.seller_name })
              : t("admin.disputes.releaseBody", {
                  seller: item.seller_name,
                  commission: formatNpr(item.commission_paisa, lang),
                })
          }
        />
      </fieldset>
      {needsCash && (
        <label className="flex min-h-11 items-start gap-3 rounded-lg bg-stone-50 px-3 py-2.5">
          <input
            type="checkbox"
            checked={cash}
            onChange={(event) => setCash(event.target.checked)}
            className="mt-1 h-5 w-5 shrink-0 accent-brand-700"
          />
          <span>
            {t("admin.disputes.cashCollected", {
              amount: formatNpr(item.cash_at_door_paisa, lang),
            })}
          </span>
        </label>
      )}
      <ReasonField
        label={t("admin.disputes.reason")}
        hint={t("admin.disputes.reasonHint")}
        value={reason}
        invalid={problem === "reason"}
        onChange={(value) => {
          setReason(value);
          if (problem === "reason") setProblem(null);
        }}
      />
      {problem && problem !== "reason" && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {t(problem)}
        </p>
      )}
      {resolve.isError && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-800">
          {t(adminErrorKey(resolve.error))}
        </p>
      )}
      <button type="submit" disabled={resolve.isPending} className="btn-primary max-sm:w-full">
        {resolve.isPending
          ? t("admin.saving")
          : outcome === "refund"
            ? t("admin.disputes.confirmRefund", { amount: refund })
            : outcome === "release"
              ? paidOut
                ? t("admin.disputes.close")
                : t("admin.disputes.confirmRelease", { amount: release })
              : t("admin.disputes.confirm")}
      </button>
    </form>
  );
}

function Choice({
  name,
  checked,
  onChange,
  title,
  body,
}: {
  name: string;
  checked: boolean;
  onChange: () => void;
  title: string;
  body: string;
}) {
  return (
    <label
      className={`flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 transition-colors ${
        checked ? "border-brand-700 bg-brand-50" : "border-stone-200 hover:border-stone-300"
      }`}
    >
      <input
        type="radio"
        name={name}
        checked={checked}
        onChange={onChange}
        className="mt-1 h-5 w-5 shrink-0 accent-brand-700"
      />
      <span>
        <span className="block font-semibold text-stone-900">{title}</span>
        <span className="block text-sm text-pretty text-stone-700">{body}</span>
      </span>
    </label>
  );
}
