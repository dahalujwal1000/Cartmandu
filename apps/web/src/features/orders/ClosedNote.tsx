import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";

import type { OrderDetail } from "../../api/client";
import { formatNpr } from "../../lib/money";
import { reasonText } from "./reasonText";

/** A cancelled or refunded order: why, if the seller did not send it, and where the money is. */
export function ClosedNote({ order }: { order: OrderDetail }) {
  const { t, i18n } = useTranslation();
  const refund = order.refund;
  let money: string;
  if (refund) {
    money = t(`orders.refund.${refund.state}`, {
      amount: formatNpr(refund.amount_paisa, i18n.language),
      method: t(`checkout.payment.${refund.method}`, { defaultValue: refund.method }),
    });
  } else {
    money = t(order.status === "REFUNDED" ? "orders.refundNote" : "orders.cancelledNote");
  }
  const why = whyNotSent(order, t);
  const cash = order.cash_refund_paisa ?? 0;
  return (
    <p role="status" className="surface p-4 text-pretty text-stone-800 sm:px-6">
      {why && <span className="font-semibold">{why} </span>}
      {money}
      {cash > 0 && (
        <span className="mt-1 block">
          {t("orders.after.cashBack", { amount: formatNpr(cash, i18n.language) })}
        </span>
      )}
    </p>
  );
}

/** Only for an order that never reached the buyer: they know their own reason, and a return is
 * explained further down the page. */
function whyNotSent(order: OrderDetail, t: TFunction): string | null {
  const last = order.events.at(-1);
  if (!last?.reason || order.events.some((event) => event.status === "COMPLETED")) return null;
  if (last.by === "seller") {
    const reason = reasonText(last.reason, last.by, t).replace(/[.।!]\s*$/, "");
    return t("orders.notSent.seller", { reason });
  }
  return last.by === "system" ? t(`orders.notSent.${last.reason}`, { defaultValue: "" }) : null;
}
