import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router-dom";

import type { OrderSummary } from "../../api/client";
import { formatDateTime } from "../../lib/dates";
import { formatNpr } from "../../lib/money";
import { useCurrentUser } from "../auth/api";
import { cartErrorKey } from "../cart/errors";
import { ProductImage } from "../catalog/ProductImage";
import { useOrders } from "./api";
import { OrderStatusBadge } from "./OrderStatusBadge";

export function OrdersPage() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const user = useCurrentUser();
  const orders = useOrders();
  const placed = params.get("placed");
  const items = orders.data?.pages.flatMap((page) => page.items) ?? [];
  const isGuest = !user.isPending && !user.data;

  return (
    <div className="space-y-5">
      {placed && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-5 py-4 text-emerald-900"
        >
          <p className="font-semibold">{t("orders.placed", { number: placed })}</p>
          {params.get("method") === "cod" && (
            <p className="mt-1 text-sm">{t("orders.placedCod")}</p>
          )}
        </div>
      )}

      <div>
        <h1 className="text-2xl font-bold">
          {isGuest ? t("orders.guestTitle") : t("orders.title")}
        </h1>
        {isGuest && <p className="mt-1 text-sm text-stone-600">{t("orders.guestNote")}</p>}
      </div>

      {orders.isPending ? (
        <div aria-busy="true" className="space-y-3">
          <div className="h-24 animate-pulse rounded-lg bg-stone-200" />
          <div className="h-24 animate-pulse rounded-lg bg-stone-200" />
          <p className="sr-only">{t("common.loading")}</p>
        </div>
      ) : orders.isError ? (
        <p role="alert" className="text-red-700">
          {t(cartErrorKey(orders.error))}
        </p>
      ) : items.length === 0 ? (
        <div className="space-y-4 py-8 text-center">
          <p className="text-stone-600">{t("orders.empty")}</p>
          <Link
            to="/products"
            className="inline-block rounded-md bg-brand-700 px-4 py-2 font-medium text-white hover:bg-brand-900"
          >
            {t("orders.startShopping")}
          </Link>
        </div>
      ) : (
        <ul className="space-y-3">
          {items.map((order) => (
            <OrderRow key={order.id} order={order} />
          ))}
        </ul>
      )}

      {orders.hasNextPage && (
        <div className="text-center">
          <button
            type="button"
            disabled={orders.isFetchingNextPage}
            onClick={() => void orders.fetchNextPage()}
            className="rounded-md border border-stone-300 bg-white px-4 py-2 text-sm font-medium hover:border-stone-400 disabled:opacity-60"
          >
            {t("orders.loadMore")}
          </button>
        </div>
      )}
    </div>
  );
}

function OrderRow({ order }: { order: OrderSummary }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;

  return (
    <li className="relative flex gap-4 rounded-lg border border-stone-200 bg-white p-4 hover:border-stone-300 focus-within:ring-2 focus-within:ring-brand-600">
      <ProductImage
        image={order.first_item?.image ?? null}
        size="thumb"
        className="h-16 w-16 shrink-0 rounded-md"
      />
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 className="font-semibold">
            {/* The whole row is clickable through this link's ::after overlay. */}
            <Link
              to={`/orders/${order.id}`}
              className="after:absolute after:inset-0 focus:outline-none"
            >
              {t("orders.number", { number: order.number })}
            </Link>
          </h2>
          <OrderStatusBadge status={order.status} />
        </div>
        <p className="line-clamp-1 text-sm text-stone-700">
          {order.first_item?.name_en}
          {order.item_count > 1 && (
            <span className="text-stone-500">
              {" "}
              · {t("orders.items", { count: order.item_count })}
            </span>
          )}
        </p>
        <p className="text-xs text-stone-500">
          {t("orders.placedOn", { date: formatDateTime(order.placed_at, lang) })} ·{" "}
          {t("orders.from", { seller: order.seller_name })}
        </p>
      </div>
      <p className="money shrink-0 font-semibold">{formatNpr(order.total_paisa, lang)}</p>
    </li>
  );
}
