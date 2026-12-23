import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { EmptyState } from "../../components/Panel";
import { api, ApiError, type RiderCashRow } from "../../api/client";
import { formatDateTime } from "../../lib/dates";
import { formatNpr, parseNpr } from "../../lib/money";
import { withSession } from "../cart/api";
import { cartErrorKey } from "../cart/errors";

const riderCashKey = ["admin", "rider-cash"] as const;

/** At checkout the same code is about an order, so this page has its own answer to it. */
function handoverErrorKey(error: unknown): string {
  const reused = error instanceof ApiError && error.problem.code === "idempotency_key_reused";
  return reused ? "admin.riderCash.errors.reused" : cartErrorKey(error);
}

/** The cash riders carry, and handovers to the hub (Nepal roadmap N6). An operational record:
 * cash-on-delivery money is already settled in the ledger at delivery (ADR 0002). */
export function RiderCashPage() {
  const { t } = useTranslation();
  const rows = useQuery({
    queryKey: riderCashKey,
    queryFn: () => withSession(() => api.GET("/api/v1/admin/rider-cash")),
  });
  const [done, setDone] = useState<string | null>(null);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="page-title">{t("admin.riderCash.title")}</h1>
        <p className="page-lead">{t("admin.riderCash.intro")}</p>
      </div>
      {done && (
        <p role="status" className="rounded-lg bg-juniper-50 px-3 py-2 text-juniper-800">
          {done}
        </p>
      )}
      {rows.isPending ? (
        <div aria-busy="true" className="h-40 animate-pulse rounded-xl bg-stone-200">
          <p className="sr-only">{t("common.loading")}</p>
        </div>
      ) : rows.isError ? (
        <p role="alert" className="text-red-700">
          {t(cartErrorKey(rows.error))}
        </p>
      ) : rows.data.length === 0 ? (
        <EmptyState title={t("admin.riderCash.empty")} />
      ) : (
        <div className="surface @container">
          <table
            aria-label={t("admin.riderCash.tableLabel")}
            className="panel-table w-full text-left text-sm"
          >
            <thead className="border-b border-stone-200 text-stone-600">
              <tr>
                <th className="w-[17%] p-3 font-semibold">{t("admin.riderCash.rider")}</th>
                <th className="w-[14%] p-3 text-right font-semibold">
                  {t("admin.riderCash.inHand")}
                </th>
                <th className="w-[15%] p-3 font-semibold">{t("admin.riderCash.last")}</th>
                <th className="p-3 font-semibold">{t("admin.riderCash.record")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {rows.data.map((row) => (
                <Row key={row.rider_id} row={row} onDone={setDone} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Row({ row, onDone }: { row: RiderCashRow; onDone: (message: string) => void }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const queryClient = useQueryClient();
  const [rupees, setRupees] = useState("");
  const [note, setNote] = useState("");
  // One key per attempt: a double click or a retry records the handover once.
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [review, setReview] = useState(false);
  const amountPaisa = parseNpr(rupees);
  const exceeds = amountPaisa !== null && amountPaisa > row.cash_in_hand_paisa;
  const valid = amountPaisa !== null && amountPaisa > 0 && !exceeds;
  const handover = useMutation({
    mutationFn: (amount: number) =>
      withSession(() =>
        api.POST("/api/v1/admin/rider-cash/{rider_id}/handovers", {
          params: { path: { rider_id: row.rider_id }, header: { "Idempotency-Key": key } },
          body: { amount_paisa: amount, note: note.trim() || null },
        }),
      ),
    onSuccess: (h) => {
      onDone(
        t("admin.riderCash.recorded", { amount: formatNpr(h.amount_paisa, lang), name: row.name }),
      );
      setReview(false);
      setRupees("");
      setNote("");
      setKey(crypto.randomUUID());
      void queryClient.invalidateQueries({ queryKey: riderCashKey });
    },
  });

  function edit() {
    if (handover.isError) {
      handover.reset();
      setKey(crypto.randomUUID());
    }
  }

  return (
    <tr className={row.over_limit ? "bg-amber-50" : undefined}>
      <td className="p-3 font-semibold max-xl:text-lg">{row.name}</td>
      <td data-label={t("admin.riderCash.inHand")} className="p-3 text-right">
        <div>
          <span className="money whitespace-nowrap font-semibold max-xl:text-lg">
            {formatNpr(row.cash_in_hand_paisa, lang)}
          </span>
          {row.over_limit && (
            <span className="mt-1 block text-xs font-semibold text-amber-900">
              {t("admin.riderCash.over", { limit: formatNpr(2_000_000, lang) })}
            </span>
          )}
        </div>
      </td>
      <td data-label={t("admin.riderCash.last")} className="p-3 text-stone-600">
        {row.last_handover_at
          ? formatDateTime(row.last_handover_at, lang)
          : t("admin.riderCash.never")}
      </td>
      <td className="p-3">
        {row.cash_in_hand_paisa === 0 ? (
          <span className="text-stone-600">{t("admin.riderCash.settled")}</span>
        ) : (
          <form
            className="flex w-full flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (valid && !handover.isPending) setReview(true);
            }}
          >
            {review && amountPaisa !== null ? (
              <div className="w-full space-y-2">
                <p role="status" className="font-semibold">
                  {t("admin.riderCash.review", {
                    name: row.name,
                    amount: formatNpr(amountPaisa, lang),
                  })}
                </p>
                {note.trim() && <p className="wrap-anywhere text-stone-600">{note.trim()}</p>}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={handover.isPending}
                    onClick={() => setReview(false)}
                  >
                    {t("common.cancel")}
                  </button>
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={!valid || handover.isPending}
                    onClick={() => {
                      if (valid && !handover.isPending) handover.mutate(amountPaisa);
                    }}
                  >
                    {t("admin.riderCash.confirm")}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <input
                  type="number"
                  placeholder={t("admin.riderCash.amount")}
                  aria-invalid={exceeds}
                  inputMode="decimal"
                  min="0.01"
                  step="0.01"
                  value={rupees}
                  onChange={(e) => {
                    edit();
                    setRupees(e.target.value);
                  }}
                  aria-label={t("admin.riderCash.amountFor", { name: row.name })}
                  className="field w-28 max-sm:w-full"
                />
                <input
                  value={note}
                  onChange={(e) => {
                    edit();
                    setNote(e.target.value);
                  }}
                  maxLength={200}
                  aria-label={t("admin.riderCash.noteFor", { name: row.name })}
                  placeholder={t("admin.riderCash.notePlaceholder")}
                  className="field min-w-32 flex-1 max-sm:basis-full"
                />
                <button
                  type="submit"
                  disabled={!valid || handover.isPending}
                  className="btn-secondary max-sm:w-full"
                >
                  {t("admin.riderCash.submit")}
                </button>
              </>
            )}
            {exceeds ? (
              <span role="alert" className="basis-full text-red-700">
                {t("admin.riderCash.errors.exceeds")}
              </span>
            ) : (
              handover.isError && (
                <span role="alert" className="basis-full text-sm text-red-700">
                  {t(handoverErrorKey(handover.error))}
                </span>
              )
            )}
          </form>
        )}
      </td>
    </tr>
  );
}
