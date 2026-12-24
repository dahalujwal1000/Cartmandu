import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { OrderStatus, SellerOrder } from "../../api/client";
import { formatDateTime } from "../../lib/dates";
import { formatNpr, formatNumber } from "../../lib/money";
import { cartErrorKey } from "../cart/errors";
import { OrderStatusBadge } from "../orders/OrderStatusBadge";
import { CannotSend } from "./CannotSend";
import { OrderItems } from "./OrderItems";
import { SendBy } from "./SendBy";
import { useShipOrder } from "./api";

/** One of my orders: what to pack, until when, and the two ways on: send it, or say I can't. */
export function OrderRow({
  order,
  onShipped,
  onCancelled,
}: {
  order: SellerOrder;
  onShipped: (order: SellerOrder) => void;
  onCancelled: (order: SellerOrder) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const ship = useShipOrder();
  const [cannot, setCannot] = useState(false);
  const asking = cannot && order.can_cancel;

  return (
    <li className="space-y-2.5 px-4 py-4 sm:px-5">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h2 className="font-sans text-base font-semibold tracking-normal text-stone-900">
              {t("orders.number", { number: order.number })}
            </h2>
            <OrderStatusBadge status={order.status as OrderStatus} forStaff />
          </div>
          <p className="text-sm text-stone-600">
            {t("orders.placedOn", { date: formatDateTime(order.placed_at, lang) })} ·{" "}
            {t("seller.deliverTo", { district: order.deliver_to_district })} ·{" "}
            {t(`checkout.payment.${order.payment_method}`)}
            {order.delivery_attempts > 0 && (
              <> · {t("seller.attempts", { n: formatNumber(order.delivery_attempts, lang) })}</>
            )}
          </p>
        </div>
        <p className="money text-lg font-bold text-stone-900">
          {formatNpr(order.total_paisa, lang)}
        </p>
      </div>
      {order.door_problem && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-pretty text-amber-900">
          <span className="font-semibold">
            {t("seller.gaveBack", {
              problem: t(`orders.after.reason.${order.door_problem.problem}`),
            })}
          </span>
          {order.door_problem.note && <> “{order.door_problem.note}”</>}
        </p>
      )}
      {order.ship_by && <SendBy day={order.ship_by} />}
      <OrderItems items={order.items} />
      {asking ? (
        <CannotSend
          order={order}
          onCancelled={() => onCancelled(order)}
          onKeep={() => setCannot(false)}
        />
      ) : (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {order.can_ship && (
            <>
              <button
                type="button"
                disabled={ship.isPending}
                onClick={() =>
                  ship.mutate(
                    { orderId: order.id, key: crypto.randomUUID() },
                    { onSuccess: () => onShipped(order) },
                  )
                }
                className="btn-primary max-sm:w-full"
              >
                {order.status === "FAILED_DELIVERY" ? t("seller.shipAgain") : t("seller.ship")}
              </button>
              <span className="text-sm text-pretty text-stone-600">{t("seller.shipNote")}</span>
            </>
          )}
          <div className="flex items-center gap-x-5 max-sm:w-full max-sm:justify-between sm:ml-auto">
            {order.can_cancel && (
              <button
                type="button"
                onClick={() => setCannot(true)}
                className="inline-flex min-h-11 items-center text-sm font-semibold text-stone-700 hover:text-red-800 hover:underline"
              >
                {t("seller.cannotSend.button")}
              </button>
            )}
            <Link
              to={`/seller/orders/${order.id}/slip`}
              className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-700 hover:underline"
            >
              {t("docs.slipLink")}
            </Link>
          </div>
        </div>
      )}
      {ship.error && (
        <p role="alert" className="text-sm text-red-700">
          {t(cartErrorKey(ship.error))}
        </p>
      )}
    </li>
  );
}
