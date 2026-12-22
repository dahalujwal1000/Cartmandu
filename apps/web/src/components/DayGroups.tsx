import type { TFunction } from "i18next";
import { useId, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { formatDay, kathmanduIsoDay } from "../lib/dates";

const DAY_MS = 86_400_000;

type Props<T> = {
  items: T[];
  at: (item: T) => string;
  /** One `<li>` for each item. */
  children: (item: T) => ReactNode;
  /** Also show the Bikram Sambat date in the headings. */
  bs?: boolean;
};

/** A newest-first list under Kathmandu day headings: Today, Yesterday, then the date. */
export function DayGroups<T>({ items, at, children, bs = false }: Props<T>) {
  const { t, i18n } = useTranslation();
  const id = useId();
  return (
    <div className="space-y-5">
      {groupByDay(items, at).map(([day, entries]) => (
        <section key={day} aria-labelledby={`${id}-${day}`} className="space-y-2">
          <h2
            id={`${id}-${day}`}
            className="font-sans text-sm font-semibold tracking-normal text-stone-600"
          >
            {dayLabel(day, t, i18n.language, bs)}
          </h2>
          <ul className="surface divide-y divide-stone-100 overflow-hidden">
            {entries.map(children)}
          </ul>
        </section>
      ))}
    </div>
  );
}

function groupByDay<T>(items: T[], at: (item: T) => string): [string, T[]][] {
  const days = new Map<string, T[]>();
  for (const item of items) {
    const day = kathmanduIsoDay(at(item));
    days.set(day, [...(days.get(day) ?? []), item]);
  }
  return [...days.entries()];
}

/** "Today", "Yesterday" or the date, for a Kathmandu day as "YYYY-MM-DD". */
export function dayLabel(day: string, t: TFunction, lang: string, bs = false): string {
  if (day === kathmanduIsoDay(new Date())) return t("common.today");
  if (day === kathmanduIsoDay(new Date(Date.now() - DAY_MS))) return t("common.yesterday");
  return formatDay(day, lang, { bs });
}
