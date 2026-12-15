import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { ProductStats } from "../../api/client";
import { formatNpr, formatNumber } from "../../lib/money";
import { useSellerAnalytics } from "./adsApi";
import { sellerErrorKey } from "./errors";

const WINDOWS = [7, 30] as const;

/** Seller analytics (N16): views, add-to-carts, orders, conversion and returns per product, for
 * the last 7 or 30 days. Views are daily counts; nothing about a visitor is kept. */
export function SellerAnalyticsPage() {
  const { t, i18n } = useTranslation();
  const [days, setDays] = useState<7 | 30>(7);
  const report = useSellerAnalytics(days);
  const lang = i18n.language;
  const n = (v: number) => formatNumber(v, lang);
  const pct = (v: number | null) =>
    v === null
      ? "—"
      : new Intl.NumberFormat(lang.startsWith("ne") ? "ne-NP" : "en-IN", {
          style: "percent",
          maximumFractionDigits: 1,
        }).format(v);
  const label = t("seller.analytics.tableLabel", { count: days });

  const cells = (r: ProductStats) => [
    n(r.views),
    n(r.cart_adds),
    n(r.orders),
    formatNpr(r.revenue_paisa, lang),
    pct(r.conversion),
    pct(r.return_rate),
  ];

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h1 className="text-[1.85rem] leading-tight font-bold sm:text-4xl">
          {t("seller.analytics.title")}
        </h1>
        <p className="max-w-[65ch] text-pretty text-stone-700">{t("seller.analytics.intro")}</p>
      </div>
      <fieldset className="flex gap-4">
        <legend className="sr-only">{t("seller.analytics.window")}</legend>
        {WINDOWS.map((w) => (
          <label key={w} className="flex items-center gap-2">
            <input type="radio" name="window" checked={days === w} onChange={() => setDays(w)} />
            {t("seller.analytics.days", { count: w })}
          </label>
        ))}
      </fieldset>
      {report.isPending ? (
        <div aria-busy="true" className="h-40 animate-pulse rounded-xl bg-stone-200">
          <p className="sr-only">{t("common.loading")}</p>
        </div>
      ) : report.isError ? (
        <p role="alert" className="text-red-700">
          {t(sellerErrorKey(report.error))}
        </p>
      ) : report.data.rows.length === 0 ? (
        <p className="surface p-6 text-stone-600">{t("seller.analytics.empty")}</p>
      ) : (
        <div className="surface overflow-x-auto">
          <table aria-label={label} className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-b border-stone-200 text-stone-600">
              <tr>
                <th className="p-3 font-semibold">{t("seller.analytics.product")}</th>
                {(["views", "cartAdds", "orders", "revenue", "conversion", "returns"] as const).map(
                  (k) => (
                    <th key={k} className="p-3 text-right font-semibold">
                      {t(`seller.analytics.${k}`)}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {report.data.rows.map((r) => (
                <tr key={r.product_slug}>
                  <th scope="row" className="p-3 font-medium">
                    {r.name}
                  </th>
                  {cells(r).map((v, i) => (
                    <td key={i} className="money p-3 text-right">
                      {v}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t border-stone-200 font-semibold">
              <tr>
                <th scope="row" className="p-3">
                  {t("seller.analytics.total")}
                </th>
                {cells(report.data.totals).map((v, i) => (
                  <td key={i} className="money p-3 text-right">
                    {v}
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      <p className="max-w-[65ch] text-sm text-stone-600">{t("seller.analytics.notes")}</p>
    </div>
  );
}
