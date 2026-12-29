import { useTranslation } from "react-i18next";

import type { OrderDetail } from "../../api/client";
import { formatDay, kathmanduIsoDay } from "../../lib/dates";

/** Until the parcel leaves: the seller's last day to send it, and what the buyer gets back if they
 * let it pass (ADR 0041). Once that day is over the order is being closed, so nothing is said. */
export function ShipPromise({ order }: { order: OrderDetail }) {
  const { t, i18n } = useTranslation();
  if (!order.ship_by || order.ship_by < kathmanduIsoDay(new Date())) return null;
  const date = formatDay(order.ship_by, i18n.language, { bs: true });
  const again = order.status === "FAILED_DELIVERY";
  const paidOnline = order.payment_method !== "cod";
  // A parcel that leaves on the last promised day cannot be there on it.
  const comesLater = !again && !order.expected_now && order.ship_by >= order.latest_date;
  const back = paidOnline ? "paid" : order.deposit_paisa > 0 ? "deposit" : "cash";

  return (
    <p className="text-stone-700">
      {t(again ? "orders.shipBy.again" : "orders.shipBy.first", { date })}{" "}
      {comesLater && `${t("orders.shipBy.overlap")} `}
      {t(`orders.shipBy.${back}`)}
    </p>
  );
}
