import { useTranslation } from "react-i18next";

import type { OrderDetail } from "../../api/client";
import { formatDay, kathmanduIsoDay } from "../../lib/dates";
import { handover } from "./handover";

type Arriving = Pick<
  OrderDetail,
  "status" | "earliest_date" | "latest_date" | "expected_now" | "can_cancel" | "pickup"
>;

function whyLater(status: Arriving["status"]) {
  if (status === "SHIPPED") return "orders.movedSent";
  return status === "FAILED_DELIVERY" ? "orders.movedAgain" : "orders.movedWaiting";
}

/** For an order on its way: when it should arrive. Once the last promised day has passed, that it
 * is late. When it leaves too late for these days, the new ones and why. */
export function ArrivalNote({ order }: { order: Arriving }) {
  const { t, i18n } = useTranslation();
  const day = (isoDate: string) => formatDay(isoDate, i18n.language, { bs: true });
  const between = (first: string, last: string, words: "expected" | "expectedNow") =>
    first === last
      ? t(`orders.${words}On`, { date: day(first), ...handover(order) })
      : t(`orders.${words}`, { from: day(first), to: day(last), ...handover(order) });
  const moved = order.expected_now;
  const now = moved && between(moved.earliest_date, moved.latest_date, "expectedNow");
  // Both are Kathmandu calendar days written as YYYY-MM-DD, so text order is date order.
  const overdue = order.latest_date < kathmanduIsoDay(new Date());

  if (overdue) {
    return (
      <p className="rounded-lg bg-amber-50 px-3 py-2.5 text-amber-900">
        <span className="font-semibold">{t("orders.late", { date: day(order.latest_date) })}</span>
        {now && ` ${now}.`}
        {order.can_cancel && ` ${t("orders.lateCancel")}`}
      </p>
    );
  }
  if (now) {
    return (
      <div className="text-stone-800">
        <p className="font-medium">{now}</p>
        <p>{t(whyLater(order.status))}</p>
      </div>
    );
  }
  return (
    <p className="font-medium text-stone-800">
      {between(order.earliest_date, order.latest_date, "expected")}
    </p>
  );
}
