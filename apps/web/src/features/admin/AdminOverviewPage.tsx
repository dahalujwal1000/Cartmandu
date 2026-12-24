import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { EmptyState } from "../../components/Panel";
import { QueueList } from "../../components/QueueList";
import { Activity } from "./Activity";
import { useAdminOverview, useAuditLog } from "./api";
import { AuditLine } from "./AuditLogPage";
import { adminErrorKey } from "./errors";

const RECENT = 6;

/** What waits for an admin, queue by queue, most urgent first; then the latest decisions. */
export function AdminOverviewPage() {
  const { t } = useTranslation();
  const overview = useAdminOverview();
  const rows = overview.data
    ? [
        {
          to: "/admin/ledger",
          label: "admin.overview.ledger",
          count: overview.data.ledger_problems ?? 0,
        },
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
        {
          to: "/admin/complaints",
          label: "admin.overview.complaints",
          count: overview.data.complaints ?? 0,
        },
        {
          to: "/admin/chat-reports",
          label: "admin.overview.chat",
          count: overview.data.chat_reports ?? 0,
        },
      ]
    : [];
  // Preserve priority within the active and empty queues.
  rows.sort((a, b) => Number(b.count > 0) - Number(a.count > 0));
  const clear = rows.length > 0 && rows.every((row) => row.count === 0);

  const urgent = rows.some((row) => row.count > 0);
  const queue = overview.isPending ? (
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
      {urgent && <QueueList rows={rows.filter((row) => row.count > 0)} />}
      {rows.some((row) => !row.count) && (
        <details className="border-t border-stone-100">
          <summary className="cursor-pointer px-5 py-3 text-sm text-stone-600">
            {t("shopUI.clearQueues", { count: rows.filter((row) => !row.count).length })}
          </summary>
          <QueueList rows={rows.filter((row) => !row.count)} />
        </details>
      )}
      <div className="flex flex-wrap items-center gap-x-4 border-t border-stone-200 px-4 py-2 text-sm sm:px-5">
        <p className="text-stone-600">{t("admin.overview.other")}</p>
        <Link
          className="inline-flex min-h-11 items-center font-semibold text-brand-700 hover:underline"
          to="/admin/ads"
        >
          {t("admin.tabs.ads")}
        </Link>
      </div>
    </section>
  );
  return (
    <div className="space-y-5">
      <Activity priority={queue} />
      <div>
        <RecentDecisions />
      </div>
    </div>
  );
}

/** The latest few audit-log entries, so a returning admin sees what changed since. */
function RecentDecisions() {
  const { t } = useTranslation();
  const log = useAuditLog(null);
  const items = (log.data?.pages[0]?.items ?? []).slice(0, RECENT);

  return (
    <section aria-labelledby="recent" className="surface overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-4 pt-2 pb-1">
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
        <ul className="divide-y divide-stone-100 border-t border-stone-100">
          {items.map((entry) => (
            <AuditLine key={entry.id} entry={entry} compact />
          ))}
        </ul>
      )}
    </section>
  );
}
