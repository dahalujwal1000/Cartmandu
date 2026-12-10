import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { SellerReturn } from "../../api/client";
import { formatDateTime } from "../../lib/dates";
import { formatNpr, formatNumber } from "../../lib/money";
import { cartErrorKey } from "../cart/errors";
import { useDecideReturn, useSellerReturns } from "./api";

/** Return requests on my orders, oldest first (ADR 0022). */
export function SellerReturnsPage() {
  const { t } = useTranslation();
  const returns = useSellerReturns();

  return (
    <div className="max-w-3xl space-y-5">
      <div className="space-y-1">
        <h1 className="text-[1.85rem] leading-tight font-semibold sm:text-4xl">
          {t("seller.returns.title")}
        </h1>
        <p className="max-w-[65ch] text-pretty text-stone-700">{t("seller.returns.intro")}</p>
      </div>
      {returns.isPending ? (
        <div aria-busy="true" className="h-28 animate-pulse rounded-xl bg-stone-200">
          <p className="sr-only">{t("common.loading")}</p>
        </div>
      ) : returns.isError ? (
        <p role="alert" className="text-red-700">
          {t(cartErrorKey(returns.error))}
        </p>
      ) : returns.data.items.length === 0 ? (
        <p className="surface px-6 py-10 text-center text-stone-600">{t("seller.returns.none")}</p>
      ) : (
        <ul className="space-y-3">
          {returns.data.items.map((item) => (
            <ReturnRow key={item.id} item={item} />
          ))}
        </ul>
      )}
    </div>
  );
}

type Step = "idle" | "refund" | "reject" | "escalate";

function ReturnRow({ item }: { item: SellerReturn }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const decide = useDecideReturn(item.id);
  const [step, setStep] = useState<Step>("idle");
  const [note, setNote] = useState("");

  return (
    <li className="surface space-y-3 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-sans text-lg font-semibold tracking-normal">
          {t("orders.number", { number: item.number })}
        </h2>
        <p className="money font-display text-lg font-semibold">
          {formatNpr(item.total_paisa, lang)}
        </p>
      </div>
      <p className="text-sm text-stone-600">
        {t("seller.returns.requested", { date: formatDateTime(item.requested_at, lang) })}
      </p>
      {item.issue && (
        <p className="rounded-lg bg-stone-100 p-3">
          <span className="font-medium">{t(`orders.after.reason.${item.issue.reason}`)}</span>
          {item.issue.details && <span className="block text-stone-700">{item.issue.details}</span>}
        </p>
      )}
      <ul className="space-y-0.5 text-stone-700">
        {item.items.map((line) => (
          <li key={line.id}>
            {formatNumber(line.quantity, lang)} ×{" "}
            {lang.startsWith("ne") && line.name_ne ? line.name_ne : line.name_en}
          </li>
        ))}
      </ul>

      {step === "idle" && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-primary" onClick={() => setStep("refund")}>
            {t("seller.returns.refund")}
          </button>
          <button type="button" className="btn-secondary" onClick={() => setStep("reject")}>
            {t("seller.returns.reject")}
          </button>
          <button type="button" className="btn-secondary" onClick={() => setStep("escalate")}>
            {t("seller.returns.escalate")}
          </button>
        </div>
      )}

      {step !== "idle" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (step !== "refund" && note.trim().length === 0) return;
            decide.mutate({ decision: step, note: step === "refund" ? null : note.trim() });
          }}
          className="space-y-3 rounded-xl border border-stone-200 bg-white p-4"
        >
          {step === "refund" ? (
            <p className="font-medium">
              {t("seller.returns.refundConfirm", { amount: formatNpr(item.total_paisa, lang) })}
            </p>
          ) : (
            <label className="block space-y-1 text-sm">
              <span>{t("seller.returns.noteLabel")}</span>
              <textarea
                required
                value={note}
                maxLength={300}
                rows={2}
                onChange={(e) => setNote(e.target.value)}
                className="field"
              />
            </label>
          )}
          {decide.error && (
            <p role="alert" className="text-sm text-red-700">
              {t(cartErrorKey(decide.error))}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={decide.isPending} className="btn-primary">
              {t(`seller.returns.confirm.${step}`)}
            </button>
            <button type="button" className="btn-secondary" onClick={() => setStep("idle")}>
              {t("common.cancel")}
            </button>
          </div>
        </form>
      )}
    </li>
  );
}
