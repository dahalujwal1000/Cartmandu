import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { ProductStats } from "../../api/client";
import { EmptyState, PageHeader } from "../../components/Panel";
import { formatNpr, formatNumber, numberLocale } from "../../lib/money";
import { useSellerAnalytics } from "./adsApi";
import { sellerErrorKey } from "./errors";

const WINDOWS = [7, 30] as const;

const COLUMNS = [
  { key: "views", label: "views", value: (r: ProductStats) => r.views },
  { key: "cart_adds", label: "cartAdds", value: (r: ProductStats) => r.cart_adds },
  { key: "orders", label: "orders", value: (r: ProductStats) => r.orders },
  { key: "revenue_paisa", label: "revenue", value: (r: ProductStats) => r.revenue_paisa },
  { key: "conversion", label: "conversion", value: (r: ProductStats) => r.conversion },
  { key: "return_rate", label: "returns", value: (r: ProductStats) => r.return_rate },
] as const;

type SortKey = "name" | (typeof COLUMNS)[number]["key"];

/** Nothing happened to it in the window: no views, no carts, no orders. */
const idle = (r: ProductStats) => r.views === 0 && r.cart_adds === 0 && r.orders === 0;

/** Seller analytics (N16): views, add-to-carts, orders, conversion and returns per product, for
 * the last 7 or 30 days. Views are daily counts; nothing about a visitor is kept. The totals
 * lead; products with no activity are folded away until asked for, so the table is about what
 * moved. */
export function SellerAnalyticsPage() {
  const { t, i18n } = useTranslation();
  const [days, setDays] = useState<7 | 30>(7);
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "views", desc: true });
  const [showIdle, setShowIdle] = useState(false);
  const report = useSellerAnalytics(days);
  const lang = i18n.language;
  const n = (v: number) => formatNumber(v, lang);
  const pct = (v: number | null) =>
    v === null
      ? "—"
      : new Intl.NumberFormat(numberLocale(lang), {
          style: "percent",
          maximumFractionDigits: 1,
        }).format(v);
  const show = (key: (typeof COLUMNS)[number]["key"], r: ProductStats) => {
    const v = r[key];
    if (key === "revenue_paisa") return formatNpr(v as number, lang);
    if (key === "conversion" || key === "return_rate") return pct(v as number | null);
    return n(v as number);
  };

  const rows = report.data?.rows;
  const idleCount = rows?.filter(idle).length ?? 0;
  const sorted = useMemo(() => {
    const list = (rows ?? []).filter((r) => showIdle || !idle(r));
    const column = COLUMNS.find((c) => c.key === sort.key);
    const factor = sort.desc ? -1 : 1;
    return [...list].sort((a, b) => {
      if (!column) return factor * a.name.localeCompare(b.name);
      // A dash (nothing to divide by) always sorts last, whichever way.
      const x = column.value(a);
      const y = column.value(b);
      if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
      return factor * (x - y) || a.name.localeCompare(b.name);
    });
  }, [rows, showIdle, sort]);

  function sortBy(key: SortKey) {
    setSort((current) =>
      current.key === key ? { key, desc: !current.desc } : { key, desc: key !== "name" },
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title={t("seller.analytics.title")}
        actions={
          <fieldset className="inline-flex rounded-xl border border-stone-300 bg-white p-0.5">
            <legend className="sr-only">{t("seller.analytics.window")}</legend>
            {WINDOWS.map((w) => (
              <label
                key={w}
                className="relative inline-flex min-h-11 cursor-pointer items-center justify-center rounded-[0.625rem] px-4 max-sm:flex-1 text-[0.95rem] font-medium text-stone-700 transition-colors duration-150 hover:text-stone-900 has-[:checked]:bg-brand-800 has-[:checked]:text-white has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-600"
              >
                <input
                  type="radio"
                  name="window"
                  checked={days === w}
                  onChange={() => setDays(w)}
                  className="sr-only"
                />
                {t("seller.analytics.days", { count: w })}
              </label>
            ))}
          </fieldset>
        }
      />
      <details>
        <summary className="cursor-pointer py-2 text-sm max-sm:py-3 font-medium text-brand-700">
          {t("seller.quick.metrics")}
        </summary>
        {t("seller.analytics.intro")}
        <p className="max-w-[78ch] text-xs leading-relaxed text-pretty text-stone-500">
          {t("seller.analytics.notes")}
        </p>
      </details>
      {report.isPending ? (
        <div aria-busy="true" className="space-y-5">
          <p className="sr-only">{t("common.loading")}</p>
          <div className="h-24 animate-pulse rounded-xl bg-stone-200" />
          <div className="h-64 animate-pulse rounded-xl bg-stone-200" />
        </div>
      ) : report.isError ? (
        <p role="alert" className="text-red-700">
          {t(sellerErrorKey(report.error))}
        </p>
      ) : report.data.rows.length === 0 ? (
        <EmptyState
          title={t("seller.analytics.empty")}
          action={
            <Link to="/seller/products/new" className="btn-primary">
              {t("seller.products.add")}
            </Link>
          }
        />
      ) : (
        <>
          {/* The window's totals, the figures a seller reads first. */}
          {idleCount !== report.data.rows.length && (
            <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-stone-200 bg-stone-100 sm:grid-cols-3 xl:grid-cols-6">
              {COLUMNS.map((c) => (
                <div key={c.key} className="bg-white px-4 py-3.5 sm:px-5">
                  <dt className="text-sm text-stone-600">{t(`seller.analytics.${c.label}`)}</dt>
                  <dd className="money mt-1 text-xl font-semibold text-stone-900">
                    {show(c.key, report.data.totals)}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          <div className="surface overflow-hidden">
            {sorted.length === 0 ? (
              <p className="px-4 py-6 text-center text-[0.95rem] text-stone-600 sm:px-5">
                {t("seller.analytics.quiet", { count: days })}
                <span className="mt-2 flex flex-wrap justify-center gap-x-4 font-medium text-brand-700">
                  {days === 7 && (
                    <button
                      type="button"
                      className="min-h-11 underline"
                      onClick={() => setDays(30)}
                    >
                      {t("shopUI.month")}
                    </button>
                  )}
                  <Link
                    to="/seller/products"
                    className="inline-flex min-h-11 items-center underline"
                  >
                    {t("shopUI.listings")}
                  </Link>
                </span>
              </p>
            ) : (
              <>
                <div className="md:hidden">
                  <div className="flex gap-2 px-4 py-2">
                    <select
                      aria-label={t("shopUI.sort")}
                      className="field min-w-0 flex-1"
                      value={sort.key}
                      onChange={(e) => sortBy(e.target.value as SortKey)}
                    >
                      <option value="name">{t("seller.analytics.product")}</option>
                      {COLUMNS.map((c) => (
                        <option key={c.key} value={c.key}>
                          {t("seller.analytics." + c.label)}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="btn-secondary"
                      aria-label={t("shopUI.reverse")}
                      onClick={() => sortBy(sort.key)}
                    >
                      {sort.desc ? "↓" : "↑"}
                    </button>
                  </div>
                  <ul className="divide-y divide-stone-200">
                    {sorted.map((r) => (
                      <li key={r.product_slug} className="px-4 py-3">
                        <Link
                          className="font-semibold text-brand-800"
                          to={"/products/" + r.product_slug}
                        >
                          {r.name}
                        </Link>
                        <dl className="mt-2 grid grid-cols-2 gap-2 text-sm">
                          {COLUMNS.map((c) => (
                            <div key={c.key}>
                              <dt className="text-stone-600">{t("seller.analytics." + c.label)}</dt>
                              <dd className="money font-medium">{show(c.key, r)}</dd>
                            </div>
                          ))}
                        </dl>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="hidden overflow-x-auto md:block">
                  <table
                    aria-label={t("seller.analytics.tableLabel", { count: days })}
                    className="w-full min-w-[760px] text-left text-sm"
                  >
                    <thead className="border-b border-stone-200 bg-stone-50/70 text-stone-600">
                      <tr>
                        <SortHeader
                          label={t("seller.analytics.product")}
                          sortKey="name"
                          sort={sort}
                          onSort={sortBy}
                          align="left"
                        />
                        {COLUMNS.map((c) => (
                          <SortHeader
                            key={c.key}
                            label={t(`seller.analytics.${c.label}`)}
                            sortKey={c.key}
                            sort={sort}
                            onSort={sortBy}
                            align="right"
                          />
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {sorted.map((r) => (
                        <tr key={r.product_slug} className="hover:bg-stone-50/60">
                          <th scope="row" className="max-w-[18rem] px-4 py-2.5 font-medium sm:px-5">
                            <Link
                              to={`/products/${r.product_slug}`}
                              lang="en"
                              className="line-clamp-1 text-stone-900 hover:text-brand-700 hover:underline"
                            >
                              {r.name}
                            </Link>
                          </th>
                          {COLUMNS.map((c) => (
                            <td key={c.key} className="money px-4 py-2.5 text-right text-stone-800">
                              {show(c.key, r)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
            {idleCount > 0 && (
              <label className="flex min-h-12 cursor-pointer items-center gap-3 border-t border-stone-100 px-4 text-sm text-stone-700 sm:px-5">
                <input
                  type="checkbox"
                  checked={showIdle}
                  onChange={(event) => setShowIdle(event.target.checked)}
                />
                {t("seller.analytics.showIdle", { count: idleCount })}
              </label>
            )}
          </div>
        </>
      )}
    </div>
  );
}

/** A column heading that sorts the table; the current order is announced through aria-sort. */
function SortHeader({
  label,
  sortKey,
  sort,
  onSort,
  align,
}: {
  label: string;
  sortKey: SortKey;
  sort: { key: SortKey; desc: boolean };
  onSort: (key: SortKey) => void;
  align: "left" | "right";
}) {
  const active = sort.key === sortKey;
  return (
    <th
      scope="col"
      aria-sort={active ? (sort.desc ? "descending" : "ascending") : undefined}
      className={`p-0 font-semibold ${align === "right" ? "text-right" : ""}`}
    >
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className={`inline-flex min-h-11 w-full items-center gap-1 px-4 whitespace-nowrap hover:text-stone-900 sm:px-5 ${
          align === "right" ? "justify-end" : ""
        } ${active ? "text-stone-900" : ""}`}
      >
        {label}
        <svg
          viewBox="0 0 12 12"
          aria-hidden="true"
          className={`h-3 w-3 shrink-0 transition-transform duration-150 ${
            active ? "opacity-100" : "opacity-0"
          } ${active && !sort.desc ? "rotate-180" : ""}`}
        >
          <path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </button>
    </th>
  );
}
