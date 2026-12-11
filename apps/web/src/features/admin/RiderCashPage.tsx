import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { api, type RiderCashRow } from "../../api/client";
import { formatDateTime } from "../../lib/dates";
import { formatNpr } from "../../lib/money";
import { withSession } from "../cart/api";
import { cartErrorKey } from "../cart/errors";

const riderCashKey = ["admin", "rider-cash"] as const;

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
        <h1 className="text-[1.85rem] leading-tight font-bold sm:text-4xl">
          {t("admin.riderCash.title")}
        </h1>
        <p className="max-w-[65ch] text-pretty text-stone-700">{t("admin.riderCash.intro")}</p>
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
        <p className="surface p-6 text-stone-600">{t("admin.riderCash.empty")}</p>
      ) : (
        <div className="surface overflow-x-auto">
          <table
            aria-label={t("admin.riderCash.tableLabel")}
            className="w-full min-w-[760px] text-left text-sm"
          >
            <thead className="border-b border-stone-200 text-stone-600">
              <tr>
                <th className="p-3 font-semibold">{t("admin.riderCash.rider")}</th>
                <th className="p-3 text-right font-semibold">{t("admin.riderCash.inHand")}</th>
                <th className="p-3 font-semibold">{t("admin.riderCash.last")}</th>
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
  const [attempt, setAttempt] = useState(0);
  const key = useMemo(() => crypto.randomUUID(), [attempt]); // eslint-disable-line react-hooks/exhaustive-deps
  const amountPaisa = Math.round(Number(rupees) * 100);
  const handover = useMutation({
    mutationFn: () =>
      withSession(() =>
        api.POST("/api/v1/admin/rider-cash/{rider_id}/handovers", {
          params: { path: { rider_id: row.rider_id }, header: { "Idempotency-Key": key } },
          body: { amount_paisa: amountPaisa, note: note.trim() || null },
        }),
      ),
    onSuccess: (h) => {
      onDone(
        t("admin.riderCash.recorded", { amount: formatNpr(h.amount_paisa, lang), name: row.name }),
      );
      setRupees("");
      setNote("");
      setAttempt((n) => n + 1);
      void queryClient.invalidateQueries({ queryKey: riderCashKey });
    },
  });

  return (
    <tr className={row.over_limit ? "bg-amber-50" : undefined}>
      <td className="p-3 font-medium">{row.name}</td>
      <td className="p-3 text-right">
        <span className="money font-semibold">{formatNpr(row.cash_in_hand_paisa, lang)}</span>
        {row.over_limit && (
          <span className="mt-1 block text-xs font-semibold text-amber-900">
            {t("admin.riderCash.over", { limit: formatNpr(2_000_000, lang) })}
          </span>
        )}
      </td>
      <td className="p-3 text-stone-600">
        {row.last_handover_at
          ? formatDateTime(row.last_handover_at, lang)
          : t("admin.riderCash.never")}
      </td>
      <td className="p-3">
        <form
          className="flex flex-wrap items-start gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (amountPaisa > 0) handover.mutate();
          }}
        >
          <input
            type="number"
            inputMode="decimal"
            min="0.01"
            step="0.01"
            value={rupees}
            onChange={(e) => setRupees(e.target.value)}
            aria-label={t("admin.riderCash.amountFor", { name: row.name })}
            className="field w-32"
          />
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={200}
            aria-label={t("admin.riderCash.noteFor", { name: row.name })}
            placeholder={t("admin.riderCash.notePlaceholder")}
            className="field min-w-0 flex-1"
          />
          <button type="submit" disabled={handover.isPending} className="btn-secondary">
            {t("admin.riderCash.submit")}
          </button>
          {handover.isError && (
            <span role="alert" className="basis-full text-sm text-red-700">
              {t(cartErrorKey(handover.error))}
            </span>
          )}
        </form>
      </td>
    </tr>
  );
}
