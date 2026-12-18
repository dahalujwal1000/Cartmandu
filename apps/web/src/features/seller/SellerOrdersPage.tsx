import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router-dom";

import type { OrderStatus, SellerOrder } from "../../api/client";
import { EmptyState, PageHeader, SkeletonRows } from "../../components/Panel";
import { formatDateTime } from "../../lib/dates";
import { formatNpr, formatNumber } from "../../lib/money";
import { cartErrorKey } from "../cart/errors";
import { OrderStatusBadge } from "../orders/OrderStatusBadge";
import { useSellerOrders, useShipOrder } from "./api";

// Match the dashboard buckets in the seller service.
const views: { id: string; label: string; statuses: OrderStatus[] }[] = [
  { id: "to_ship", label: "seller.overview.toShip", statuses: ["PAID_HELD", "COD_PENDING"] },
  { id: "failed_delivery", label: "seller.overview.failed", statuses: ["FAILED_DELIVERY"] },
  {
    id: "on_the_way",
    label: "seller.overview.onTheWay",
    statuses: ["SHIPPED", "DELIVERED_AWAITING_OTP"],
  },
  {
    id: "awaiting_payment",
    label: "seller.overview.awaitingPayment",
    statuses: ["PLACED", "PAYMENT_PENDING"],
  },
];
export function SellerOrdersPage() {
  const { t } = useTranslation();
  const orders = useSellerOrders();
  const [params, setParams] = useSearchParams();
  const view = views.find((v) => v.id === params.get("view"));
  const items = (orders.data?.items ?? []).filter(
    (order) => !view || view.statuses.some((status) => status === order.status),
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title={t("seller.ordersTitle")}
        actions={
          <select
            className="field max-w-full sm:w-72"
            aria-label={t("seller.filterOrders")}
            value={view?.id ?? ""}
            onChange={(event) => setParams(event.target.value ? { view: event.target.value } : {})}
          >
            <option value="">{t("seller.allOrders")}</option>
            {views.map((option) => (
              <option key={option.id} value={option.id}>
                {t(option.label)}
              </option>
            ))}
          </select>
        }
      />
      {orders.data && orders.data.items.length >= 50 && (
        <p className="text-sm text-stone-600">{t("seller.recentOrders")}</p>
      )}
      {orders.isPending ? (
        <SkeletonRows label={t("common.loading")} rows={3} />
      ) : orders.isError ? (
        <p role="alert" className="text-red-700">
          {t(cartErrorKey(orders.error))}
        </p>
      ) : !items.length && view ? (
        <EmptyState
          title={t("seller.emptyView")}
          body={
            <Link
              to="/seller/orders"
              className="inline-flex min-h-11 items-center text-brand-700 underline"
            >
              {t("seller.allOrders")}
            </Link>
          }
        />
      ) : items.length === 0 ? (
        <EmptyState title={t("seller.noOrders")} body={t("seller.noOrdersBody")} />
      ) : (
        <ul className="surface divide-y divide-stone-100 overflow-hidden">
          {items.map((order) => (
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
    <li className="space-y-2.5 px-4 py-4 sm:px-5">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h2 className="font-sans text-base font-semibold tracking-normal text-stone-900">
              {t("orders.number", { number: order.number })}
            </h2>
            <OrderStatusBadge status={order.status as OrderStatus} />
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
        <p className="money text-[1.0625rem] font-bold text-stone-900">
          {formatNpr(order.total_paisa, lang)}
        </p>
      </div>
      <ul className="space-y-0.5 text-[0.95rem] text-stone-800">
        {order.items.map((item) => (
          <li key={item.id}>
            <span lang="en">{item.name_en}</span>{" "}
            <span className="whitespace-nowrap text-stone-600">
              × {formatNumber(item.quantity, lang)}
            </span>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {order.can_ship && (
          <>
            <button
              type="button"
              disabled={ship.isPending}
              onClick={() => ship.mutate({ orderId: order.id, key: crypto.randomUUID() })}
              className="btn-primary max-sm:w-full"
            >
              {order.status === "FAILED_DELIVERY" ? t("seller.shipAgain") : t("seller.ship")}
            </button>
            <span className="text-sm text-pretty text-stone-600">{t("seller.shipNote")}</span>
          </>
        )}
        <Link
          to={`/seller/orders/${order.id}/slip`}
          className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-700 hover:underline sm:ml-auto"
        >
          {t("docs.slipLink")}
        </Link>
      </div>
      {ship.error && (
        <p role="alert" className="text-sm text-red-700">
          {t(cartErrorKey(ship.error))}
        </p>
      )}
    </li>
  );
}
