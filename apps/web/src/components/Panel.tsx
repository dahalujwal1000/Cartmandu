import type { ReactNode } from "react";

/**
 * Building blocks for the work pages (seller panel, admin panel, account): one title size, one
 * status vocabulary, one empty state. DESIGN.md, Panels.
 */

/** The page's title, an optional one-paragraph lead, and its main actions on the right. */
export function PageHeader({
  title,
  lead,
  actions,
}: {
  title: ReactNode;
  lead?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0 space-y-1.5">
        <h1 className="page-title">{title}</h1>
        {lead && <p className="page-lead">{lead}</p>}
      </div>
      {actions && (
        // Phones: the actions share the row and wrap whole, never mid-label.
        <div className="flex w-full flex-wrap gap-2 sm:w-auto [&>*]:whitespace-nowrap max-sm:[&>*]:flex-1">
          {actions}
        </div>
      )}
    </div>
  );
}

export type ChipTone = "neutral" | "navy" | "gold" | "green" | "red";

const TONES: Record<ChipTone, string> = {
  neutral: "bg-stone-100 text-stone-700 ring-stone-200",
  navy: "bg-brand-50 text-brand-800 ring-brand-100",
  // Gold wash is for money only: held payments and deposits (DESIGN.md, Gold Ink on Gold Wash).
  gold: "bg-brass-50 text-brass-800 ring-brass-100",
  green: "bg-juniper-50 text-juniper-800 ring-juniper-100",
  red: "bg-red-50 text-red-800 ring-red-100",
};

/** A short status in words, never colour alone: "Running", "Waiting", "Verified". */
export function StatusChip({
  tone = "neutral",
  children,
  className = "",
}: {
  tone?: ChipTone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[0.8125rem] leading-5 font-semibold whitespace-nowrap ring-1 ring-inset ${TONES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

/** An empty list that says what will appear here and, when there is one, what to do next. */
export function EmptyState({
  title,
  body,
  action,
}: {
  title: ReactNode;
  body?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="surface flex flex-col items-center gap-2 px-6 py-10 text-center">
      <p className="font-semibold text-stone-900">{title}</p>
      {body && <p className="max-w-[52ch] text-[0.95rem] text-pretty text-stone-600">{body}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

/** Initials on a navy tint: a person at a glance in long lists of accounts. */
export function Avatar({ name, size = "md" }: { name: string; size?: "md" | "lg" }) {
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full bg-brand-50 font-semibold text-brand-800 ring-1 ring-brand-100 ring-inset ${
        size === "lg" ? "h-14 w-14 text-lg" : "h-10 w-10 text-[0.9375rem]"
      }`}
    >
      {initials || "?"}
    </span>
  );
}

/** Loading placeholder shaped like the content it stands in for. */
export function SkeletonRows({ rows = 4, label }: { rows?: number; label: string }) {
  return (
    <div aria-busy="true" className="surface divide-y divide-stone-100">
      <p className="sr-only">{label}</p>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-4 px-5 py-4">
          <span className="h-10 w-10 shrink-0 animate-pulse rounded-lg bg-stone-200" />
          <span className="flex-1 space-y-2">
            <span className="block h-3.5 w-2/5 animate-pulse rounded bg-stone-200" />
            <span className="block h-3 w-3/5 animate-pulse rounded bg-stone-100" />
          </span>
        </div>
      ))}
    </div>
  );
}
