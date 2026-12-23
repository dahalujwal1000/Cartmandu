import { useTranslation } from "react-i18next";

import { formatDay, kathmanduIsoDay } from "../../lib/dates";

const DAY_MS = 86_400_000;

/** When an order must leave (ADR 0041). It stands out from the day before the last one. */
export function SendBy({ day }: { day: string }) {
  const { t, i18n } = useTranslation();
  // Kathmandu calendar days written as YYYY-MM-DD, so text order is date order.
  const today = kathmanduIsoDay(new Date());
  const tomorrow = kathmanduIsoDay(new Date(Date.now() + DAY_MS));

  if (day > tomorrow) {
    return (
      <p className="text-sm font-semibold text-stone-800">
        {t("seller.sendBy.day", { date: formatDay(day, i18n.language) })}
      </p>
    );
  }
  const when = day === tomorrow ? "tomorrow" : day === today ? "today" : "over";
  return (
    <p className="w-fit rounded-lg bg-amber-50 px-3 py-1.5 text-sm font-semibold text-pretty text-amber-900">
      {t(`seller.sendBy.${when}`)}
    </p>
  );
}
