import { useId } from "react";
import { useTranslation } from "react-i18next";

import type { ProductStats, SellerAnalytics } from "../../api/client";
import { Segmented } from "../../components/Segmented";
import { formatNpr, formatNumber } from "../../lib/money";
import { DayBars } from "./DayBars";

/** What can be drawn. Conversion and returns stay figures: with a few orders a day they would only
 *  jump between nothing and everything. */
const MEASURES = [
  { key: "views", label: "views" },
  { key: "cart_adds", label: "cartAdds" },
  { key: "orders", label: "orders" },
  { key: "revenue_paisa", label: "revenue" },
] as const;

export type Measure = (typeof MEASURES)[number]["key"];

const TOP_PRODUCTS = 5;

/** Two graphs of one measure: on which days, and for which products. */
export function AnalyticsGraphs({
  report,
  measure,
  onMeasure,
}: {
  report: SellerAnalytics;
  measure: Measure;
  onMeasure: (measure: Measure) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const label = MEASURES.find((m) => m.key === measure)?.label ?? "views";
  const name = t(`seller.analytics.${label}`);
  const isMoney = measure === "revenue_paisa";
  const format = (value: number) => (isMoney ? formatNpr(value, lang) : formatNumber(value, lang));
  const read = (value: number) =>
    isMoney ? format(value) : t(`seller.analytics.graphs.${label}`, { count: value });

  return (
    <section className="surface space-y-5 px-4 py-4 sm:px-5">
      <Segmented
        name="measure"
        legend={t("seller.analytics.graphs.measure")}
        options={MEASURES.map((m) => ({ value: m.key, label: t(`seller.analytics.${m.label}`) }))}
        value={measure}
        onChange={onMeasure}
        className="max-sm:grid max-sm:w-full max-sm:grid-cols-2"
      />
      {report.totals[measure] === 0 ? (
        <p className="py-12 text-center text-[0.95rem] text-stone-600">
          {t(`seller.analytics.graphs.none.${label}`, { n: report.days })}
        </p>
      ) : (
        <div className="grid gap-x-10 gap-y-7 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <DayBars
            key={report.days}
            points={report.daily.map((d) => ({ day: d.day, value: d[measure] }))}
            measure={name}
            read={read}
            format={format}
          />
          <TopProducts rows={report.rows} measure={measure} name={name} format={format} />
        </div>
      )}
    </section>
  );
}

/** The products with the most of it, longest bar first. */
function TopProducts({
  rows,
  measure,
  name,
  format,
}: {
  rows: ProductStats[];
  measure: Measure;
  name: string;
  format: (value: number) => string;
}) {
  const { t } = useTranslation();
  const title = useId();
  const ranked = rows
    .filter((r) => r[measure] > 0)
    .sort((a, b) => b[measure] - a[measure] || a.name.localeCompare(b.name));
  const high = ranked[0]?.[measure] ?? 1;

  return (
    <div className="min-w-0">
      <h2 id={title} className="panel-title">
        {t("seller.analytics.graphs.byProduct", { measure: name })}
      </h2>
      <ol aria-labelledby={title} className="mt-3 space-y-3">
        {ranked.slice(0, TOP_PRODUCTS).map((r) => (
          <li key={r.product_slug}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span lang="en" className="min-w-0 truncate text-stone-800">
                {r.name}
              </span>
              <span className="money font-semibold text-stone-900">{format(r[measure])}</span>
            </div>
            <div
              aria-hidden="true"
              className="mt-1 h-2 min-w-[3px] rounded-r-[3px] bg-brand-700"
              style={{ width: `${(r[measure] / high) * 100}%` }}
            />
          </li>
        ))}
      </ol>
      {ranked.length > TOP_PRODUCTS && (
        <p className="mt-3 text-xs text-stone-600">
          {t("seller.analytics.graphs.top", { n: TOP_PRODUCTS })}
        </p>
      )}
    </div>
  );
}
