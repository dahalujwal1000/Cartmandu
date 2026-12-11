import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

import type { SaleEventOut } from "../../api/client";
import { formatDateTime } from "../../lib/dates";
import { cartErrorKey } from "../cart/errors";
import { saleName, useAdminSales, useCreateSale, useEndSale } from "../sales/api";

/** Festival sales (N9, ADR 0034): an admin sets the dates; sellers opt in their own prices. */
export function SalesPage() {
  const { t } = useTranslation();
  const sales = useAdminSales();
  const [done, setDone] = useState<string | null>(null);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-[1.85rem] leading-tight font-bold sm:text-4xl">
          {t("admin.sales.title")}
        </h1>
        <p className="max-w-[65ch] text-pretty text-stone-700">{t("admin.sales.intro")}</p>
      </div>
      {done && (
        <p role="status" className="rounded-lg bg-juniper-50 px-3 py-2 text-juniper-800">
          {done}
        </p>
      )}
      <CreateForm onDone={setDone} />
      {sales.isPending ? (
        <div aria-busy="true" className="h-40 animate-pulse rounded-xl bg-stone-200">
          <p className="sr-only">{t("common.loading")}</p>
        </div>
      ) : sales.isError ? (
        <p role="alert" className="text-red-700">
          {t(cartErrorKey(sales.error))}
        </p>
      ) : sales.data.length === 0 ? (
        <p className="surface p-6 text-stone-600">{t("admin.sales.empty")}</p>
      ) : (
        <div className="surface overflow-x-auto">
          <table
            aria-label={t("admin.sales.tableLabel")}
            className="w-full min-w-[720px] text-left text-sm"
          >
            <thead className="border-b border-stone-200 text-stone-600">
              <tr>
                <th className="p-3 font-semibold">{t("admin.sales.name")}</th>
                <th className="p-3 font-semibold">{t("admin.sales.starts")}</th>
                <th className="p-3 font-semibold">{t("admin.sales.ends")}</th>
                <th className="p-3 font-semibold">{t("admin.sales.status")}</th>
                <th className="p-3 font-semibold">
                  <span className="sr-only">{t("admin.sales.actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {sales.data.map((sale) => (
                <Row key={sale.id} sale={sale} onDone={setDone} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function CreateForm({ onDone }: { onDone: (message: string) => void }) {
  const { t } = useTranslation();
  const create = useCreateSale();
  const [nameEn, setNameEn] = useState("");
  const [nameNe, setNameNe] = useState("");
  const [starts, setStarts] = useState("");
  const [ends, setEnds] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  function submit(e: FormEvent) {
    e.preventDefault();
    const start = new Date(starts);
    const end = new Date(ends);
    if (nameEn.trim().length < 2 || isNaN(start.getTime()) || isNaN(end.getTime())) {
      return setProblem(t("admin.sales.incomplete"));
    }
    if (end <= start) return setProblem(t("admin.sales.endBeforeStart"));
    setProblem(null);
    create.mutate(
      {
        name_en: nameEn.trim(),
        name_ne: nameNe.trim() || null,
        starts_at: start.toISOString(),
        ends_at: end.toISOString(),
      },
      {
        onSuccess: (sale) => {
          onDone(t("admin.sales.created", { name: sale.name_en }));
          setNameEn("");
          setNameNe("");
          setStarts("");
          setEnds("");
        },
      },
    );
  }

  return (
    <form onSubmit={submit} noValidate className="surface grid gap-3 p-5 sm:grid-cols-2">
      <h2 className="text-lg font-bold sm:col-span-2">{t("admin.sales.new")}</h2>
      <label className="space-y-1 text-sm font-medium">
        <span className="block">{t("admin.sales.nameEn")}</span>
        <input
          value={nameEn}
          maxLength={80}
          onChange={(e) => setNameEn(e.target.value)}
          className="field w-full"
        />
      </label>
      <label className="space-y-1 text-sm font-medium">
        <span className="block">{t("admin.sales.nameNe")}</span>
        <input
          value={nameNe}
          maxLength={80}
          lang="ne"
          onChange={(e) => setNameNe(e.target.value)}
          className="field w-full"
        />
      </label>
      <label className="space-y-1 text-sm font-medium">
        <span className="block">{t("admin.sales.starts")}</span>
        <input
          type="datetime-local"
          value={starts}
          onChange={(e) => setStarts(e.target.value)}
          className="field w-full"
        />
      </label>
      <label className="space-y-1 text-sm font-medium">
        <span className="block">{t("admin.sales.ends")}</span>
        <input
          type="datetime-local"
          value={ends}
          onChange={(e) => setEnds(e.target.value)}
          className="field w-full"
        />
      </label>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <button type="submit" disabled={create.isPending} className="btn-primary">
          {t("admin.sales.create")}
        </button>
        {problem && <p className="text-sm text-red-700">{problem}</p>}
        {create.isError && (
          <p role="alert" className="text-sm text-red-700">
            {t(cartErrorKey(create.error))}
          </p>
        )}
      </div>
    </form>
  );
}

function Row({ sale, onDone }: { sale: SaleEventOut; onDone: (message: string) => void }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const end = useEndSale();
  const [confirming, setConfirming] = useState(false);
  const name = saleName(sale, lang);

  return (
    <tr>
      <td className="p-3 font-medium">{name}</td>
      <td className="p-3">{formatDateTime(sale.starts_at, lang)}</td>
      <td className="p-3">{formatDateTime(sale.ends_at, lang)}</td>
      <td className="p-3">{t(`admin.sales.statuses.${sale.status}`)}</td>
      <td className="p-3">
        {sale.status === "ended" ? null : confirming ? (
          <span className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={end.isPending}
              onClick={() =>
                end.mutate(sale.id, {
                  onSuccess: () => {
                    setConfirming(false);
                    onDone(t("admin.sales.ended", { name }));
                  },
                })
              }
              className="btn-danger"
            >
              {t("admin.sales.confirmEnd")}
            </button>
            <button type="button" onClick={() => setConfirming(false)} className="btn-secondary">
              {t("admin.sales.keep")}
            </button>
          </span>
        ) : (
          <button
            type="button"
            aria-label={t("admin.sales.endLabel", { name })}
            onClick={() => setConfirming(true)}
            className="btn-secondary"
          >
            {t("admin.sales.end")}
          </button>
        )}
        {end.isError && (
          <p role="alert" className="mt-1 text-red-700">
            {t(cartErrorKey(end.error))}
          </p>
        )}
      </td>
    </tr>
  );
}
