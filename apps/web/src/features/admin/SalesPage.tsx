import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "../../components/icons";
import type { AdminSaleOut } from "../../api/client";
import { formatDate, formatTime } from "../../lib/dates";
import { formatNumber } from "../../lib/money";
import { cartErrorKey } from "../cart/errors";
import { saleName, useAdminSales } from "../sales/api";
import { ManageSale, SaleForm, ThemeForm } from "./SaleForms";
import { ShopLookRow } from "./ShopLook";

const filters = ["all", "running", "upcoming", "ended"] as const;
const tones = {
  running: "bg-juniper-50 text-juniper-800",
  upcoming: "bg-brass-50 text-stone-800",
  ended: "bg-stone-100 text-stone-700",
};
type Action = { kind: "create" } | { kind: "edit" | "manage" | "theme"; sale: AdminSaleOut };
export function SalesPage() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const sales = useAdminSales();
  const [action, setAction] = useState<Action | null>(null);
  const [status, setStatus] = useState<(typeof filters)[number]>("all");
  const [search, setSearch] = useState("");
  const [done, setDone] = useState("");
  const all = sales.data ?? [];
  const rows = all
    .filter(
      (s) =>
        (status === "all" || s.status === status) &&
        [s.name_en, s.name_ne].some((n) => n?.toLowerCase().includes(search.trim().toLowerCase())),
    )
    .sort(
      (a, b) =>
        filters.indexOf(a.status) - filters.indexOf(b.status) ||
        (a.status === "upcoming"
          ? Date.parse(a.starts_at) - Date.parse(b.starts_at)
          : Date.parse(b.ends_at) - Date.parse(a.ends_at)),
    );
  const close = () => setAction(null);
  const currentSale =
    action && action.kind !== "create"
      ? (all.find((s) => s.id === action.sale.id) ?? action.sale)
      : undefined;
  function complete(message: string) {
    setDone(message);
    close();
    setStatus("all");
    setSearch("");
  }
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title">{t("admin.sales.title")}</h1>
        <button type="button" className="btn-primary" onClick={() => setAction({ kind: "create" })}>
          <Icon name="plus" />
          {t("admin.sales.create")}
        </button>
      </div>
      {done && (
        <p role="status" className="rounded-lg bg-juniper-50 px-3 py-2 text-juniper-800">
          {done}
        </p>
      )}
      <ShopLookRow onSaved={setDone} />
      {sales.isPending ? (
        <div aria-busy="true" className="h-40 animate-pulse rounded-xl bg-stone-200">
          <p className="sr-only">{t("common.loading")}</p>
        </div>
      ) : sales.isError ? (
        <p role="alert">{t(cartErrorKey(sales.error))}</p>
      ) : (
        <div className="surface @container">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-b border-stone-200 p-4">
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {filters.map((f) => (
                <button
                  key={f}
                  type="button"
                  aria-pressed={status === f}
                  onClick={() => setStatus(f)}
                  className="min-h-11 border-b-2 border-transparent text-sm font-medium text-stone-600 aria-pressed:border-brand-800 aria-pressed:text-brand-900"
                >
                  {t(`admin.sales.statuses.${f}`)}{" "}
                  <span className="ml-1 tabular-nums">
                    {formatNumber(
                      f === "all" ? all.length : all.filter((s) => s.status === f).length,
                      lang,
                    )}
                  </span>
                </button>
              ))}
            </div>
            <input
              className="field min-h-11 w-full @2xl:w-56"
              type="search"
              aria-label={t("admin.sales.search")}
              placeholder={t("admin.sales.search")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {!rows.length ? (
            <p role="status" className="p-8 text-center text-stone-600">
              {t(all.length ? "admin.sales.noMatches" : "admin.sales.empty")}
            </p>
          ) : (
            <table
              className="panel-table w-full text-left text-sm"
              aria-label={t("admin.sales.tableLabel")}
            >
              <thead className="border-b border-stone-200 text-stone-600">
                <tr>
                  {(["name", "status", "starts", "ends", "actions"] as const).map((key) => (
                    <th key={key} className="p-4 font-semibold">
                      {t(`admin.sales.${key}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200">
                {rows.map((sale) => {
                  const name = saleName(sale, lang);
                  const cancelled =
                    sale.status === "ended" &&
                    Date.parse(sale.ends_at) < Date.parse(sale.starts_at);
                  return (
                    <tr key={sale.id}>
                      <td className="max-w-72 p-4 wrap-anywhere">
                        <span className="font-semibold">{name}</span>
                        {sale.theme && sale.theme !== "classic" && (
                          <span className="block text-xs font-medium text-brand-800">
                            {t(`festival.names.${sale.theme}`)}
                          </span>
                        )}
                        {sale.offer_count != null && (
                          <p className="mt-1 text-sm font-normal text-stone-600">
                            {t("admin.sales.offers", { count: sale.offer_count })} ·{" "}
                            {t("catalog.sellers", { count: sale.seller_count })}
                          </p>
                        )}
                        {sale.status === "running" && sale.offer_count === 0 && (
                          <p className="mt-2 rounded-lg bg-red-50 px-2.5 py-2 text-sm font-medium text-red-800">
                            {t("admin.sales.emptyRunning")}
                          </p>
                        )}
                      </td>
                      <td className="p-4" data-label={t("admin.sales.status")}>
                        <span
                          className={
                            "rounded-md px-2 py-1 text-xs font-semibold " + tones[sale.status]
                          }
                        >
                          {cancelled
                            ? t("admin.sales.cancelledStatus")
                            : t(`admin.sales.statuses.${sale.status}`)}
                        </span>
                      </td>
                      {(["starts", "ends"] as const).map((k) => {
                        if (cancelled && k === "starts")
                          return (
                            <td key={k} className="p-4" data-label={t("admin.sales.starts")}>
                              —
                            </td>
                          );
                        const stamp = k === "starts" ? sale.starts_at : sale.ends_at;
                        return (
                          <td
                            key={k}
                            className="p-4"
                            data-label={t(
                              cancelled ? "admin.sales.cancelledOn" : `admin.sales.${k}`,
                            )}
                          >
                            <time dateTime={stamp}>
                              {formatDate(stamp, lang)}{" "}
                              <span className="text-stone-600 @[52rem]:block">
                                {formatTime(stamp, lang)}
                              </span>
                            </time>
                          </td>
                        );
                      })}
                      <td className="p-4">
                        <button
                          type="button"
                          aria-label={t("admin.sales.manageLabel", { name })}
                          className="btn-secondary min-h-11 max-sm:w-full"
                          onClick={() => setAction({ kind: "manage", sale })}
                        >
                          {t("admin.sales.manage")}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          <p className="border-t border-stone-200 px-4 py-3 text-xs text-stone-600">
            {t("admin.sales.zone")}
          </p>
        </div>
      )}
      {action &&
        (action.kind === "theme" ? (
          <ThemeForm sale={currentSale ?? action.sale} close={close} complete={complete} />
        ) : action.kind === "manage" ? (
          <ManageSale
            sale={currentSale ?? action.sale}
            close={close}
            complete={complete}
            pickTheme={() => setAction({ kind: "theme", sale: action.sale })}
            edit={() => setAction({ kind: "edit", sale: action.sale })}
          />
        ) : (
          <SaleForm
            sale={action.kind === "edit" ? action.sale : undefined}
            close={close}
            complete={complete}
          />
        ))}
    </div>
  );
}
