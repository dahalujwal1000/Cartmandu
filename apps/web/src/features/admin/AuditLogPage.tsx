import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";

import type { AuditEntity, AuditEntry } from "../../api/client";
import { formatDateTime } from "../../lib/dates";
import { formatNpr } from "../../lib/money";
import { useAuditLog } from "./api";
import { adminErrorKey } from "./errors";

const FILTERS: (AuditEntity | null)[] = [
  null,
  "seller",
  "order",
  "review",
  "coupon",
  "user",
  "ad_campaign",
  "search_synonym",
  "rider",
];

/** Every admin decision, newest first. Rows cannot be edited or deleted (database trigger). */
export function AuditLogPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const raw = params.get("type");
  const entity = FILTERS.find((f) => f !== null && f === raw) ?? null;
  const log = useAuditLog(entity);
  const items = log.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <div className="space-y-5">
      <h1 className="text-[1.85rem] leading-tight font-semibold sm:text-4xl">
        {t("admin.audit.title")}
      </h1>
      <p className="max-w-[65ch] text-pretty text-stone-700">{t("admin.audit.intro")}</p>
      <div className="flex flex-wrap gap-2">
        {FILTERS.map((value) => (
          <button
            key={value ?? "all"}
            type="button"
            aria-pressed={entity === value}
            onClick={() => setParams(value ? { type: value } : {}, { replace: true })}
            className={`inline-flex min-h-11 items-center rounded-full border px-4 text-[0.95rem] font-semibold transition-colors ${
              entity === value
                ? "border-brand-800 bg-brand-800 text-white"
                : "border-stone-300 bg-white text-stone-800 hover:border-stone-400"
            }`}
          >
            {t(`admin.audit.filters.${value ?? "all"}`)}
          </button>
        ))}
      </div>
      {log.isPending ? (
        <div aria-busy="true" className="h-40 animate-pulse rounded-xl bg-stone-200">
          <p className="sr-only">{t("common.loading")}</p>
        </div>
      ) : log.isError ? (
        <p role="alert" className="text-red-700">
          {t(adminErrorKey(log.error))}
        </p>
      ) : items.length === 0 ? (
        <p className="surface px-6 py-10 text-center text-stone-600">{t("admin.audit.empty")}</p>
      ) : (
        <ul className="surface divide-y divide-stone-100">
          {items.map((entry) => (
            <EntryRow key={entry.id} entry={entry} />
          ))}
        </ul>
      )}
      {log.hasNextPage && (
        <button
          type="button"
          disabled={log.isFetchingNextPage}
          onClick={() => void log.fetchNextPage()}
          className="btn-secondary max-sm:w-full"
        >
          {t("admin.showMore")}
        </button>
      )}
    </div>
  );
}

function EntryRow({ entry }: { entry: AuditEntry }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const details = entry.details as Record<string, unknown>;
  const reason = typeof details.reason === "string" ? details.reason : null;
  const extras = [
    typeof details.listings_hidden === "number" && details.listings_hidden > 0
      ? t("admin.audit.listingsHidden", { count: details.listings_hidden })
      : null,
    typeof details.held_paisa === "number" && details.held_paisa > 0
      ? t("admin.audit.held", { amount: formatNpr(details.held_paisa, lang) })
      : null,
    typeof details.cash_collected_paisa === "number"
      ? t("admin.audit.cash", { amount: formatNpr(details.cash_collected_paisa, lang) })
      : null,
  ].filter(Boolean);

  return (
    <li className="space-y-1 p-4 sm:px-5">
      <p className="font-semibold text-stone-900">
        {t(`admin.audit.actions.${entry.action}`, {
          label: entry.label,
          defaultValue: `${entry.action} · ${entry.label}`,
        })}
      </p>
      <p className="text-sm text-stone-600">
        {t("admin.audit.by", { name: entry.actor_name, at: formatDateTime(entry.at, lang) })}
      </p>
      {reason && (
        <p className="text-[0.95rem] text-pretty text-stone-800">
          <span className="text-stone-600">{t("admin.audit.reason")}: </span>
          <span lang="en">{reason}</span>
        </p>
      )}
      {extras.length > 0 && <p className="text-sm text-stone-600">{extras.join(" · ")}</p>}
    </li>
  );
}
