import { useTranslation } from "react-i18next";

import type { DeliveryEstimate } from "../../api/client";
import { formatDay, kathmanduIsoDay } from "../../lib/dates";
import { arriveBy, lastOrderDay } from "./festivalCalendar";
import { useGiftFestival } from "./shopLook";

/** Under a product's delivery days: whether it should arrive before the festival that is near, by
 * the same estimate (ADR 0048). Nothing when no festival is near. */
export function FestivalArrival({ estimate }: { estimate: DeliveryEstimate | undefined }) {
  const { t, i18n } = useTranslation();
  const festival = useGiftFestival();
  const today = kathmanduIsoDay(new Date());
  if (!festival?.date || arriveBy(festival.date) < today) return null;
  // The estimate is on its way: its line has its place already.
  if (!estimate) return <p aria-hidden="true">&nbsp;</p>;

  const lastDay = lastOrderDay(festival.date, estimate.days_max);
  const inTime = lastDay >= today;
  // Only the fastest delivery would still be there in time.
  const maybe = lastOrderDay(festival.date, estimate.days_min) >= today;
  const key = inTime ? (lastDay === today ? "today" : "before") : maybe ? "maybe" : "after";
  return (
    <p className={inTime ? "font-medium text-stone-900" : "text-stone-700"}>
      {t(`festival.arrival.${key}`, {
        festival: t(
          festival.date.needed ? "festival.arrival.tika" : `festival.names.${festival.theme}`,
        ),
        date: formatDay(lastDay, i18n.language),
      })}
    </p>
  );
}
