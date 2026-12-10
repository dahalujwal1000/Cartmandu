import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { OrderStatus, SellerOrder } from "../../api/client";
import { formatDateTime } from "../../lib/dates";
import { formatNpr, formatNumber } from "../../lib/money";
import { cartErrorKey } from "../cart/errors";
import { OrderStatusBadge } from "../orders/OrderStatusBadge";
import { useSellerOrders, useShipOrder } from "./api";

/** The seller's orders and the Ship button (Phase 3 slice 2), inside the seller panel. */
export function SellerOrdersPage() {
  const { t } = useTranslation();
  const orders = useSellerOrders();

  return (
    <div className="max-w-3xl space-y-5">
      <h1 className="text-[1.85rem] leading-tight font-semibold sm:text-4xl">
        {t("seller.ordersTitle")}
      </h1>
      {orders.isPending ? (
        <div aria-busy="true" className="h-28 animate-pulse rounded-xl bg-stone-200">
          <p className="sr-only">{t("common.loading")}</p>
        </div>
      ) : orders.isError ? (
        <p role="alert" className="text-red-700">
          {t(cartErrorKey(orders.error))}
        </p>
      ) : orders.data.items.length === 0 ? (
        <p className="surface px-6 py-10 text-center text-stone-600">{t("seller.noOrders")}</p>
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
    <li className="surface space-y-3 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="font-sans text-lg font-semibold tracking-normal">
            {t("orders.number", { number: order.number })}
          </h2>
          <OrderStatusBadge status={order.status as OrderStatus} />
        </div>
        <p className="money font-display text-lg font-semibold">
          {formatNpr(order.total_paisa, lang)}
        </p>
      </div>
      <ul className="space-y-0.5 text-stone-700">
        {order.items.map((item) => (
          <li key={item.id}>
            {item.name_en}{" "}
            <span className="whitespace-nowrap">× {formatNumber(item.quantity, lang)}</span>
          </li>
        ))}
      </ul>
      <p className="text-sm text-stone-600">
        {t("orders.placedOn", { date: formatDateTime(order.placed_at, lang) })} ·{" "}
        {t("seller.deliverTo", { district: order.deliver_to_district })} ·{" "}
        {t(`checkout.payment.${order.payment_method}`)}
        {order.delivery_attempts > 0 && (
          <> · {t("seller.attempts", { n: formatNumber(order.delivery_attempts, lang) })}</>
        )}
      </p>
      <Link to={`/seller/orders/${order.id}/slip`} className="text-sm text-brand-700 underline">
        {t("docs.slipLink")}
      </Link>
      {order.can_ship && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-stone-100 pt-3">
          <button
            type="button"
            disabled={ship.isPending}
            onClick={() => ship.mutate({ orderId: order.id, key: crypto.randomUUID() })}
            className="btn-primary max-sm:w-full"
          >
            {order.status === "FAILED_DELIVERY" ? t("seller.shipAgain") : t("seller.ship")}
          </button>
          <span className="text-sm text-pretty text-stone-600">{t("seller.shipNote")}</span>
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
