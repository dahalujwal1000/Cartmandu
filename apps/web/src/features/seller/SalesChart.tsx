import { useTranslation } from "react-i18next";

import type { SalesPoint } from "../../api/client";
import { formatDay } from "../../lib/dates";
import { formatNpr, formatNumber } from "../../lib/money";

/** One bar per day of delivered sales. The bars are decorative; the same figures are in a
 *  table for screen readers (days with sales only, so it stays short). */
export function SalesChart({ days }: { days: SalesPoint[] }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const high = Math.max(...days.map((d) => d.gross_paisa), 1);
  const first = days[0];
  const withSales = days.filter((d) => d.orders > 0);

  return (
    <div className="space-y-1.5">
      <div aria-hidden="true" className="flex h-28 items-end gap-[3px] border-b border-stone-300">
        {days.map((d) => (
          <span
            key={d.day}
            title={
              d.orders ? `${formatDay(d.day, lang)}: ${formatNpr(d.gross_paisa, lang)}` : undefined
            }
            className={`flex-1 rounded-t-[3px] ${d.orders ? "bg-brand-600" : "bg-transparent"}`}
            style={{ height: d.orders ? `${Math.max((d.gross_paisa / high) * 100, 4)}%` : 0 }}
          />
        ))}
      </div>
      <div aria-hidden="true" className="flex justify-between text-xs text-stone-500">
        <span>{first ? formatDay(first.day, lang) : null}</span>
        <span>{t("seller.overview.today")}</span>
      </div>
      {withSales.length > 0 && (
        <table className="sr-only">
          <caption>{t("seller.overview.salesTable")}</caption>
          <thead>
            <tr>
              <th scope="col">{t("seller.overview.day")}</th>
              <th scope="col">{t("seller.overview.orders")}</th>
              <th scope="col">{t("seller.overview.amount")}</th>
            </tr>
          </thead>
          <tbody>
            {withSales.map((d) => (
              <tr key={d.day}>
                <th scope="row">{formatDay(d.day, lang)}</th>
                <td>{formatNumber(d.orders, lang)}</td>
                <td>{formatNpr(d.gross_paisa, lang)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
