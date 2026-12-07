import { useTranslation } from "react-i18next";

import type { OrderStatus, SellerOrder } from "../../api/client";
import { formatDateTime } from "../../lib/dates";
import { formatNpr, formatNumber } from "../../lib/money";
import { cartErrorKey } from "../cart/errors";
import { OrderStatusBadge } from "../orders/OrderStatusBadge";
import { useSellerOrders, useShipOrder } from "./api";

/** Phase 3 slice 2: the seller's orders and the Ship button. The full panel comes in slice 4. */
export function SellerOrdersPage() {
  const { t } = useTranslation();
  const orders = useSellerOrders();

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{t("seller.ordersTitle")}</h1>
      {orders.isPending ? (
        <div aria-busy="true" className="h-24 animate-pulse rounded-lg bg-stone-200">
          <p className="sr-only">{t("common.loading")}</p>
        </div>
      ) : orders.isError ? (
        <p role="alert" className="text-red-700">
          {t(cartErrorKey(orders.error))}
        </p>
      ) : orders.data.items.length === 0 ? (
        <p className="py-8 text-center text-stone-600">{t("seller.noOrders")}</p>
      ) : (
        <ul className="space-y-3">
          {orders.data.items.map((order) => (
            <OrderRow key={order.id} order={order} />
          ))}
        </ul>
      )}
    </div>
  );
}

function OrderRow({ order }: { order: SellerOrder }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const ship = useShipOrder();

  return (
    <li className="space-y-2 rounded-lg border border-stone-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="font-semibold">{t("orders.number", { number: order.number })}</h2>
          <OrderStatusBadge status={order.status as OrderStatus} />
        </div>
        <p className="money font-semibold">{formatNpr(order.total_paisa, lang)}</p>
      </div>
      <ul className="text-sm text-stone-700">
        {order.items.map((item) => (
          <li key={item.id}>
            {item.name_en} × {formatNumber(item.quantity, lang)}
          </li>
        ))}
      </ul>
      <p className="text-xs text-stone-500">
        {t("orders.placedOn", { date: formatDateTime(order.placed_at, lang) })} ·{" "}
        {t("seller.deliverTo", { district: order.deliver_to_district })} ·{" "}
        {t(`checkout.payment.${order.payment_method}`)}
        {order.delivery_attempts > 0 && (
          <> · {t("seller.attempts", { n: formatNumber(order.delivery_attempts, lang) })}</>
        )}
      </p>
      {order.can_ship && (
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            disabled={ship.isPending}
            onClick={() => ship.mutate({ orderId: order.id, key: crypto.randomUUID() })}
            className="rounded-md bg-brand-700 px-4 py-2 text-sm font-medium text-white hover:bg-brand-900 disabled:opacity-60"
          >
            {order.status === "FAILED_DELIVERY" ? t("seller.shipAgain") : t("seller.ship")}
          </button>
          <span className="text-xs text-stone-600">{t("seller.shipNote")}</span>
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
