import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";

import type { AuditEntity, AuditEntry } from "../../api/client";
import { EmptyState, PageHeader, SkeletonRows } from "../../components/Panel";
import { Icon, type IconName } from "../../components/icons";
import { formatDay, formatTime, kathmanduIsoDay } from "../../lib/dates";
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
  "sale_event",
  "category",
  "search_synonym",
  "rider",
];

/** Every admin decision, newest first, a day at a time. Rows cannot be edited or deleted
 *  (database trigger). */
export function AuditLogPage() {
  const { t, i18n } = useTranslation();
  const [params, setParams] = useSearchParams();
  const raw = params.get("type");
  const entity = FILTERS.find((f) => f !== null && f === raw) ?? null;
  const log = useAuditLog(entity);
  const items = log.data?.pages.flatMap((page) => page.items) ?? [];
  const days = groupByDay(items);

  return (
    <div className="space-y-5">
      <PageHeader title={t("admin.audit.title")} lead={t("admin.audit.intro")} />
      <div role="group" aria-label={t("admin.audit.filterLabel")} className="flex flex-wrap gap-2">
        {FILTERS.map((value) => (
          <button
            key={value ?? "all"}
            type="button"
            aria-pressed={entity === value}
            onClick={() => setParams(value ? { type: value } : {}, { replace: true })}
            className="chip"
          >
            {t(`admin.audit.filters.${value ?? "all"}`)}
          </button>
        ))}
      </div>
      {log.isPending ? (
        <SkeletonRows label={t("common.loading")} rows={5} />
      ) : log.isError ? (
        <p role="alert" className="text-red-700">
          {t(adminErrorKey(log.error))}
        </p>
      ) : items.length === 0 ? (
        <EmptyState title={t("admin.audit.empty")} />
      ) : (
        <div className="space-y-5">
          {days.map(([day, entries]) => (
            <section key={day} aria-labelledby={`day-${day}`} className="space-y-2">
              <h2
                id={`day-${day}`}
                className="font-sans text-sm font-semibold tracking-normal text-stone-600"
              >
                {dayLabel(day, t, i18n.language)}
              </h2>
              <ul className="surface divide-y divide-stone-100 overflow-hidden">
                {entries.map((entry) => (
                  <AuditLine key={entry.id} entry={entry} />
                ))}
              </ul>
            </section>
          ))}
        </div>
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

function groupByDay(items: AuditEntry[]): [string, AuditEntry[]][] {
  const days = new Map<string, AuditEntry[]>();
  for (const entry of items) {
    const day = kathmanduIsoDay(entry.at);
    days.set(day, [...(days.get(day) ?? []), entry]);
  }
  return [...days.entries()];
}

function dayLabel(day: string, t: TFunction, lang: string): string {
  const today = kathmanduIsoDay(new Date());
  const yesterday = kathmanduIsoDay(new Date(Date.now() - 86_400_000));
  if (day === today) return t("admin.audit.today");
  if (day === yesterday) return t("admin.audit.yesterday");
  return formatDay(day, lang);
}

const ICONS: Record<string, IconName> = {
  seller: "store",
  order: "box",
  review: "star",
  coupon: "tag",
  user: "person",
  ad_campaign: "megaphone",
  search_synonym: "search",
  rider: "money",
  sale_event: "bolt",
  category: "folder",
  pickup_point: "pin",
  chat_message: "chat",
  question: "chat",
  answer: "chat",
};

// Turned something down or took it away; let something through. Everything else is neutral.
const DECLINE = /(rejected|remove|removed|deactivate|deleted|_hide|cancelled|ended|pause)$/;
const ALLOW = /(verified|approved|publish|reactivate|resume|kept|released)$/;

/** What was decided, in words: "Rejected seller Pokhara Lokta Crafts". */
export function auditSentence(entry: AuditEntry, t: TFunction): string {
  const details = entry.details as Record<string, unknown>;
  // Entries about pickup points and hidden questions carry their name in the details.
  const label =
    entry.label ||
    (typeof details.name === "string" ? details.name : "") ||
    (typeof details.product === "string" ? details.product : "");
  return t(`admin.audit.actions.${entry.action}`, {
    label,
    defaultValue: `${entry.action} · ${label}`,
  });
}

/** One decision: what, who and when, the reason given, and what it moved. `compact` drops the
 *  reason and details (the overview's recent list). */
export function AuditLine({ entry, compact = false }: { entry: AuditEntry; compact?: boolean }) {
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
  const tone = DECLINE.test(entry.action)
    ? "bg-red-50 text-red-700 ring-red-100"
    : ALLOW.test(entry.action)
      ? "bg-juniper-50 text-juniper-700 ring-juniper-100"
      : "bg-brand-50 text-brand-700 ring-brand-100";

  return (
    <li className="flex gap-3.5 px-4 py-3.5 sm:px-5">
      <span
        className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset ${tone}`}
      >
        <Icon name={ICONS[entry.entity_type] ?? "clock"} className="h-[18px] w-[18px]" />
      </span>
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="font-semibold text-stone-900">{auditSentence(entry, t)}</p>
        <p className="text-sm text-stone-600">
          {compact
            ? t("admin.audit.by", {
                name: entry.actor_name,
                at: formatDateTimeShort(entry.at, t, lang),
              })
            : t("admin.audit.by", { name: entry.actor_name, at: formatTime(entry.at, lang) })}
        </p>
        {!compact && reason && (
          <p className="pt-0.5 text-[0.95rem] text-pretty text-stone-800">
            <span className="text-stone-600">{t("admin.audit.reason")}: </span>
            <span lang="en">{reason}</span>
          </p>
        )}
        {!compact && extras.length > 0 && (
          <p className="text-sm text-stone-600">{extras.join(" · ")}</p>
        )}
      </div>
    </li>
  );
}

/** "Today, 14:05" or "Tue, 8 Dec, 14:05": for a list that is not grouped by day. */
function formatDateTimeShort(at: string, t: TFunction, lang: string): string {
  return `${dayLabel(kathmanduIsoDay(at), t, lang)}, ${formatTime(at, lang)}`;
}
