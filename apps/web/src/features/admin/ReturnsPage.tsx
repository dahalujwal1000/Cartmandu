import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

import type { ReturnCase } from "../../api/client";
import { formatNpr } from "../../lib/money";
import { useAdminReturns, useDecideReturnAsAdmin } from "./api";
import { CaseFacts } from "./CaseFacts";
import { adminErrorKey } from "./errors";
import { REASON_MIN, ReasonField } from "./ReasonField";

/** Returns the seller has not decided yet, longest waiting first (ADR 0022). */
export function ReturnsPage() {
  const { t } = useTranslation();
  const returns = useAdminReturns();
  const items = returns.data?.pages.flatMap((page) => page.items) ?? [];
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <div className="space-y-5">
      <h1 className="text-[1.85rem] leading-tight font-semibold sm:text-4xl">
        {t("admin.returns.title")}
      </h1>
      <p className="max-w-[65ch] text-pretty text-stone-700">{t("admin.returns.intro")}</p>
      {notice && (
        <p role="status" className="rounded-xl bg-juniper-50 px-4 py-3 text-juniper-800">
          {notice}
        </p>
      )}
      {returns.isPending ? (
        <div aria-busy="true" className="h-56 animate-pulse rounded-xl bg-stone-200">
          <p className="sr-only">{t("common.loading")}</p>
        </div>
      ) : returns.isError ? (
        <p role="alert" className="text-red-700">
          {t(adminErrorKey(returns.error))}
        </p>
      ) : items.length === 0 ? (
        <p className="surface px-6 py-10 text-center text-stone-600">{t("admin.returns.empty")}</p>
      ) : (
        <ul className="space-y-4">
          {items.map((item) => (
            <li key={item.id} className="surface space-y-4 p-4 sm:p-5">
              {item.issue && (
                <p className="rounded-lg bg-stone-100 p-3">
                  <span className="font-medium">
                    {t(`orders.after.reason.${item.issue.reason}`)}
                  </span>
                  {item.issue.details && (
                    <span className="block text-stone-700">{item.issue.details}</span>
                  )}
                </p>
              )}
              <CaseFacts order={item} />
              <Decision item={item} onDone={setNotice} />
            </li>
          ))}
        </ul>
      )}
      {returns.hasNextPage && (
        <button
          type="button"
          disabled={returns.isFetchingNextPage}
          onClick={() => void returns.fetchNextPage()}
          className="btn-secondary max-sm:w-full"
        >
          {t("admin.showMore")}
        </button>
      )}
    </div>
  );
}

function Decision({ item, onDone }: { item: ReturnCase; onDone: (notice: string) => void }) {
  const { t, i18n } = useTranslation();
  const decide = useDecideReturnAsAdmin();
  const [key] = useState(() => crypto.randomUUID());
  const [outcome, setOutcome] = useState<"refund" | "reject" | null>(null);
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const amount = formatNpr(item.refund_to_buyer_paisa, i18n.language);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!outcome) return setProblem("admin.returns.chooseOutcome");
    if (outcome === "reject" && reason.trim().length < REASON_MIN) return setProblem("reason");
    setProblem(null);
    decide.mutate(
      { orderId: item.id, key, outcome, reason: reason.trim() || null },
      {
        onSuccess: () =>
          onDone(
            outcome === "refund"
              ? t("admin.returns.refunded", { number: item.number, amount })
              : t("admin.returns.rejected", { number: item.number }),
          ),
      },
    );
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-3 border-t border-stone-100 pt-4">
      <fieldset className="space-y-2">
        <legend className="mb-1 font-semibold">{t("admin.returns.decide")}</legend>
        {(["refund", "reject"] as const).map((choice) => (
          <label key={choice} className="flex min-h-11 items-center gap-3">
            <input
              type="radio"
              name={`return-${item.id}`}
              checked={outcome === choice}
              onChange={() => setOutcome(choice)}
              className="h-5 w-5 accent-brand-700"
            />
            {choice === "refund"
              ? t("admin.returns.refund", { amount })
              : t("admin.returns.reject")}
          </label>
        ))}
      </fieldset>
      <ReasonField
        label={t("admin.returns.reason")}
        hint={t("admin.returns.reasonHint")}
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
      {decide.isError && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-800">
          {t(adminErrorKey(decide.error))}
        </p>
      )}
      <button type="submit" disabled={decide.isPending} className="btn-primary max-sm:w-full">
        {decide.isPending ? t("admin.saving") : t("admin.returns.confirm")}
      </button>
    </form>
  );
}
