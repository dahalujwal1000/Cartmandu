import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { EmptyState, PageHeader } from "../../components/Panel";
import { formatNumber } from "../../lib/money";
import { useAdminOverview, useAuditLog } from "./api";
import { AuditLine } from "./AuditLogPage";
import { adminErrorKey } from "./errors";

const RECENT = 6;

/** What waits for an admin, queue by queue, most urgent first; then the latest decisions. */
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
      <PageHeader title={t("admin.overview.title")} lead={t("admin.overview.note")} />
      {overview.isPending ? (
        <div aria-busy="true" className="h-32 animate-pulse rounded-xl bg-stone-200">
          <p className="sr-only">{t("common.loading")}</p>
        </div>
      ) : overview.isError ? (
        <p role="alert" className="text-red-700">
          {t(adminErrorKey(overview.error))}
        </p>
      ) : (
        <section aria-labelledby="waiting" className="surface overflow-hidden">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 pt-4 sm:px-5">
            <h2 id="waiting" className="panel-title">
              {t("admin.overview.needsYou")}
            </h2>
            {clear && <p className="text-sm text-stone-600">{t("admin.overview.allClear")}</p>}
          </div>
          {/* Each queue is a door: the label first (it names the link), the count above it. */}
          <ul className="mt-3 border-t border-stone-100 lg:grid lg:grid-cols-5">
            {rows.map((row) => (
              <li
                key={row.to}
                className="border-stone-100 max-lg:border-b max-lg:last:border-b-0 lg:border-l lg:first:border-l-0"
              >
                <Link
                  to={row.to}
                  className="group flex min-h-12 items-center justify-between gap-3 px-4 py-2.5 transition-colors duration-150 hover:bg-stone-50 sm:px-5 lg:h-full lg:flex-col-reverse lg:items-start lg:justify-end lg:gap-1 lg:py-4"
                >
                  <span
                    className={`text-[0.9375rem] leading-snug group-hover:text-stone-900 ${
                      row.count > 0 ? "font-medium text-stone-900" : "text-stone-600"
                    }`}
                  >
                    {t(row.label)}
                  </span>
                  <span
                    className={`money text-xl leading-none font-semibold lg:text-[1.75rem] ${
                      row.count > 0 ? "text-brand-700" : "text-stone-400"
                    }`}
                  >
                    {formatNumber(row.count, i18n.language)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <RecentDecisions />
    </div>
  );
}

/** The latest few audit-log entries, so a returning admin sees what changed since. */
function RecentDecisions() {
  const { t } = useTranslation();
  const log = useAuditLog(null);
  const items = (log.data?.pages[0]?.items ?? []).slice(0, RECENT);

  return (
    <section aria-labelledby="recent" className="space-y-2">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="recent" className="panel-title">
          {t("admin.overview.recent")}
        </h2>
        <Link
          to="/admin/audit"
          className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-700 hover:underline"
        >
          {t("admin.overview.openAudit")}
        </Link>
      </div>
      {log.isPending ? (
        <div aria-busy="true" className="h-40 animate-pulse rounded-xl bg-stone-200" />
      ) : log.isError ? (
        <p role="alert" className="text-sm text-red-700">
          {t(adminErrorKey(log.error))}
        </p>
      ) : items.length === 0 ? (
        <EmptyState title={t("admin.audit.empty")} />
      ) : (
        <ul className="surface divide-y divide-stone-100 overflow-hidden">
          {items.map((entry) => (
            <AuditLine key={entry.id} entry={entry} compact />
          ))}
        </ul>
      )}
    </section>
  );
}
