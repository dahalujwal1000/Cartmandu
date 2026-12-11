import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router-dom";

import type { OrderSummary } from "../../api/client";
import { formatDateTime } from "../../lib/dates";
import { BuyAgainButton } from "./BuyAgainButton";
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
        <div role="status" className="overflow-hidden rounded-2xl bg-brand-900 text-white">
          <div className="px-5 py-5 sm:px-7 sm:py-6">
            <p className="font-display text-2xl font-semibold text-balance">
              {t("orders.placed", { number: placed })}
            </p>
            {params.get("method") === "cod" && (
              <p className="mt-1 text-brand-100">{t("orders.placedCod")}</p>
            )}
            {["esewa", "khalti", "fonepay", "connectips"].includes(params.get("method") ?? "") && (
              <p className="mt-1 text-brand-100">
                {t("orders.placedPaid", { method: t(`checkout.payment.${params.get("method")}`) })}
              </p>
            )}
          </div>
          {/* The buyer learns about the code now, not when the rider is already at the door. */}
          <p className="border-t border-brand-800 bg-brand-950/40 px-5 py-3.5 text-sm text-pretty text-brass-100 sm:px-7">
            {t("orders.codeComing")}
          </p>
        </div>
      )}

      <div>
        <h1 className="text-[1.85rem] leading-tight font-semibold sm:text-4xl">
          {isGuest ? t("orders.guestTitle") : t("orders.title")}
        </h1>
        {isGuest && <p className="mt-1 text-sm text-stone-600">{t("orders.guestNote")}</p>}
      </div>

      {orders.isPending ? (
        <div aria-busy="true" className="space-y-3">
          <div className="h-24 animate-pulse rounded-xl bg-stone-200" />
          <div className="h-24 animate-pulse rounded-xl bg-stone-200" />
          <p className="sr-only">{t("common.loading")}</p>
        </div>
      ) : orders.isError ? (
        <p role="alert" className="text-red-700">
          {t(cartErrorKey(orders.error))}
        </p>
      ) : items.length === 0 ? (
        <div className="surface space-y-4 px-6 py-10 text-center">
          <p className="text-stone-600">{t("orders.empty")}</p>
          <Link to="/products" className="btn-primary">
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
            className="btn-secondary px-6"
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
    <li className="surface relative flex gap-4 p-4 transition-colors hover:border-stone-300 focus-within:ring-2 focus-within:ring-brand-600 sm:p-5">
      <ProductImage
        image={order.first_item?.image ?? null}
        size="thumb"
        className="h-16 w-16 shrink-0 rounded-lg"
      />
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {/* nowrap: an order number must never break at its hyphens. */}
          <h2 className="font-sans font-semibold tracking-normal whitespace-nowrap">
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
          {t("orders.placedOn", { date: formatDateTime(order.placed_at, lang, { bs: true }) })} ·{" "}
          {t("orders.from", { seller: order.seller_name })}
        </p>
        {/* Above the row link's overlay, so it gets its own click. */}
        <div className="relative z-10">
          <BuyAgainButton order={order} />
        </div>
      </div>
      <p className="money shrink-0 font-semibold">{formatNpr(order.total_paisa, lang)}</p>
    </li>
  );
}
