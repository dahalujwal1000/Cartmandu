import { useState } from "react";
import { useTranslation } from "react-i18next";

import { EmptyState } from "../../components/Panel";
import type { SellerReturn } from "../../api/client";
import { formatDateTime } from "../../lib/dates";
import { formatNpr } from "../../lib/money";
import { cartErrorKey } from "../cart/errors";
import { BuyerWords } from "../orders/BuyerWords";
import { OrderItems } from "./OrderItems";
import { useDecideReturn, useSellerDisputes, useSellerReturns } from "./api";

type IssueList = ReturnType<typeof useSellerReturns>;
const rows = (list: IssueList) => list.data?.pages.flatMap((page) => page.items) ?? [];

/** Return requests on my orders and open disputes, longest waiting first (ADR 0022). */
export function SellerReturnsPage() {
  const { t } = useTranslation();
  const returns = useSellerReturns();
  const disputes = useSellerDisputes();
  const waiting = rows(returns);

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h1 className="page-title">{t("seller.returns.title")}</h1>
        <p className="page-lead">{t("seller.returns.intro")}</p>
      </div>
      {returns.isPending ? (
        <div aria-busy="true" className="h-28 animate-pulse rounded-xl bg-stone-200">
          <p className="sr-only">{t("common.loading")}</p>
        </div>
      ) : (
        <>
          {waiting.length > 0 ? (
            <section aria-labelledby="waiting" className="space-y-3">
              <h2 id="waiting" className="panel-title">
                {t("seller.returns.waiting")}
              </h2>
              <ul className="space-y-3">
                {waiting.map((item) => (
                  <ReturnRow key={item.id} item={item} />
                ))}
              </ul>
              <ListEnd list={returns} />
            </section>
          ) : returns.isError ? (
            <ListEnd list={returns} />
          ) : (
            <EmptyState title={t("seller.returns.none")} />
          )}
          <Disputes list={disputes} />
        </>
      )}
    </div>
  );
}

function Disputes({ list }: { list: IssueList }) {
  const { t } = useTranslation();
  const items = rows(list);
  if (items.length === 0) return <ListEnd list={list} />;
  return (
    <section aria-labelledby="disputes" className="space-y-3">
      <div className="space-y-1">
        <h2 id="disputes" className="panel-title">
          {t("seller.returns.disputes")}
        </h2>
        <p className="text-sm text-pretty text-stone-600">{t("seller.returns.disputesBody")}</p>
      </div>
      <ul className="space-y-3">
        {items.map((item) => (
          <li key={item.id} className="surface space-y-3 p-4 sm:p-5">
            <Facts item={item} since="seller.returns.disputedSince" />
          </li>
        ))}
      </ul>
      <ListEnd list={list} />
    </section>
  );
}

/** The next page, and what went wrong if one did not come. The rows already here stay. */
function ListEnd({ list }: { list: IssueList }) {
  const { t } = useTranslation();
  return (
    <>
      {list.isError && (
        <p role="alert" className="text-red-700">
          {t(cartErrorKey(list.error))}
        </p>
      )}
      {list.hasNextPage && (
        <button
          type="button"
          disabled={list.isFetchingNextPage}
          onClick={() => void list.fetchNextPage()}
          className="btn-secondary max-sm:w-full"
        >
          {t("seller.payouts.showMore")}
        </button>
      )}
    </>
  );
}

/** The order, when it came back, what the buyer said and what was in it. */
function Facts({ item, since }: { item: SellerReturn; since: string }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-sans text-base font-semibold tracking-normal">
          {t("orders.number", { number: item.number })}
        </h3>
        <p className="money text-[1.0625rem] font-bold">{formatNpr(item.total_paisa, lang)}</p>
      </div>
      <p className="text-sm text-stone-600">
        {t(since, { date: formatDateTime(item.requested_at, lang) })}
      </p>
      {item.issue && <BuyerWords issue={item.issue} />}
      <OrderItems items={item.items} />
    </>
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
      <Facts item={item} since="seller.returns.requested" />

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
