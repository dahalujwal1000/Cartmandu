import { useTranslation } from "react-i18next";

import type { OrderDetail } from "../../api/client";
import { formatDay, kathmanduIsoDay } from "../../lib/dates";
import { handover } from "./handover";

/** For an order on its way: when it should arrive or, once the last expected day has passed, that
 * it is late. */
export function ArrivalNote({
  order,
}: {
  order: Pick<OrderDetail, "earliest_date" | "latest_date" | "can_cancel" | "pickup">;
}) {
  const { t, i18n } = useTranslation();
  const day = (isoDate: string) => formatDay(isoDate, i18n.language, { bs: true });
  // Both are Kathmandu calendar days written as YYYY-MM-DD, so text order is date order.
  const overdue = order.latest_date < kathmanduIsoDay(new Date());

  if (overdue) {
    return (
      <p className="rounded-lg bg-amber-50 px-3 py-2.5 text-amber-900">
        <span className="font-semibold">{t("orders.late", { date: day(order.latest_date) })}</span>
        {order.can_cancel && ` ${t("orders.lateCancel")}`}
      </p>
    );
  }
  return (
    <p className="font-medium text-stone-800">
      {order.earliest_date === order.latest_date
        ? t("orders.expectedOn", { date: day(order.earliest_date), ...handover(order) })
        : t("orders.expected", {
            from: day(order.earliest_date),
            to: day(order.latest_date),
            ...handover(order),
          })}
    </p>
  );
}
