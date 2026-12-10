import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { formatNumber } from "../../lib/money";
import { useAdminOverview } from "./api";
import { adminErrorKey } from "./errors";

/** What waits for an admin, queue by queue, most urgent first. */
export function AdminOverviewPage() {
  const { t, i18n } = useTranslation();
  const overview = useAdminOverview();
  const rows = overview.data
    ? [
        { to: "/admin/disputes", label: "admin.overview.disputes", count: overview.data.disputes },
        {
          to: "/admin/returns",
          label: "admin.overview.returns",
          count: overview.data.returns_waiting ?? 0,
        },
        {
          to: "/admin/flagged",
          label: "admin.overview.flagged",
          count: overview.data.flagged_orders,
        },
        {
          to: "/admin/reviews",
          label: "admin.overview.reviews",
          count: overview.data.held_reviews,
        },
        {
          to: "/admin/sellers",
          label: "admin.overview.sellers",
          count: overview.data.pending_sellers,
        },
      ]
    : [];
  const clear = rows.length > 0 && rows.every((row) => row.count === 0);

  return (
    <div className="space-y-5">
      <h1 className="text-[1.85rem] leading-tight font-semibold sm:text-4xl">
        {t("admin.overview.title")}
      </h1>
      {overview.isPending ? (
        <div aria-busy="true" className="h-40 animate-pulse rounded-xl bg-stone-200">
          <p className="sr-only">{t("common.loading")}</p>
        </div>
      ) : overview.isError ? (
        <p role="alert" className="text-red-700">
          {t(adminErrorKey(overview.error))}
        </p>
      ) : (
        <section aria-labelledby="waiting" className="surface max-w-2xl space-y-3 p-4 sm:p-5">
          <h2 id="waiting" className="text-lg font-semibold">
            {t("admin.overview.needsYou")}
          </h2>
          {clear && <p className="text-stone-700">{t("admin.overview.allClear")}</p>}
          <ul className="divide-y divide-stone-100">
            {rows.map((row) => (
              <li key={row.to}>
                <Link
                  to={row.to}
                  className="flex min-h-12 items-center justify-between gap-3 py-1.5 hover:text-brand-800"
                >
                  <span className={row.count > 0 ? "font-medium text-stone-900" : "text-stone-600"}>
                    {t(row.label)}
                  </span>
                  <span
                    className={
                      row.count > 0
                        ? "money inline-flex min-w-8 justify-center rounded-full bg-brand-700 px-2.5 py-0.5 text-sm font-semibold text-white"
                        : "money px-2.5 text-sm font-semibold text-stone-500"
                    }
                  >
                    {formatNumber(row.count, i18n.language)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="text-sm text-pretty text-stone-600">{t("admin.overview.note")}</p>
        </section>
      )}
    </div>
  );
}
