import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router-dom";

import type { OrderSummary } from "../../api/client";
import { Box, Loading } from "../../components/Skeletons";
import { formatDateTime, formatTime } from "../../lib/dates";
import { BuyAgainButton } from "./BuyAgainButton";
import { formatNpr } from "../../lib/money";
import { productName } from "../../lib/productName";
import { useDebounced } from "../../hooks/useDebounced";
import { useCurrentUser } from "../auth/api";
import { SignInLink } from "../auth/login/LoginDialog";
import { cartErrorKey } from "../cart/errors";
import { ProductImage } from "../catalog/ProductImage";
import { orderPriority, useOrders } from "./api";
import { ORDER_STATUSES, OrderStatusBadge } from "./OrderStatusBadge";
import { PayButton } from "./PayNow";

const TYPING_PAUSE_MS = 250;

export function OrdersPage() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const user = useCurrentUser();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const term = useDebounced(search.trim(), TYPING_PAUSE_MS);
  const orders = useOrders(
    true,
    term,
    ORDER_STATUSES.find((s) => s === status),
  );
  const placed = params.get("placed");
  const items = orders.data?.pages.flatMap((page) => page.items) ?? [];
  items.sort((a, b) => orderPriority(a.status) - orderPriority(b.status));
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
        <h1 className="text-3xl leading-tight font-semibold sm:text-4xl">
          {isGuest ? t("orders.guestTitle") : t("orders.title")}
        </h1>
        {isGuest && items.length > 0 && (
          <p className="mt-1 text-sm text-stone-600">
            {t("orders.guestNote")} <TrackLink />
          </p>
        )}
      </div>

      {(items.length > 1 || search || term || status || orders.hasNextPage) && (
        <div className="flex flex-wrap gap-2">
          <input
            type="search"
            className="field min-w-0 flex-[1_1_16rem]"
            aria-label={t("shopUI.orders")}
            placeholder={t("shopUI.orders")}
            maxLength={160}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            className="field w-auto max-w-full"
            aria-label={t("shopUI.state")}
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">{t("shopUI.all")}</option>
            {ORDER_STATUSES.map((s) => (
              <option key={s} value={s}>
                {t(`orders.status.${s}`)}
              </option>
            ))}
          </select>
        </div>
      )}
      {orders.isPending ? (
        <Loading className="space-y-3">
          {Array.from({ length: 4 }, (_, i) => (
            <Box key={i} className="h-44 rounded-xl sm:h-29" />
          ))}
        </Loading>
      ) : orders.isError ? (
        <p role="alert" className="text-red-700">
          {t(cartErrorKey(orders.error))}
        </p>
      ) : items.length === 0 && !term && !status ? (
        <div className="surface space-y-4 px-6 py-10 text-center">
          <div className="space-y-1">
            <p className="font-semibold text-stone-900">
              {t(isGuest ? "orders.guestEmpty" : "orders.empty")}
            </p>
            {isGuest && (
              <p className="text-stone-600">
                {t("orders.guestSignIn")}{" "}
                <SignInLink from="/orders" className="font-medium text-brand-700 underline">
                  {t("auth.login.link")}
                </SignInLink>
                <br />
                {t("orders.guestElsewhere")} <TrackLink />
              </p>
            )}
          </div>
          <Link to="/products" className="btn-primary">
            {t("orders.startShopping")}
          </Link>
        </div>
      ) : (
        <>
          {(term || status) && (
            <p role="status" className="text-sm text-stone-600">
              {t("shopUI.found", { count: items.length })}
            </p>
          )}
          <ul className="space-y-3">
            {items.map((order) => (
              <OrderRow key={order.id} order={order} />
            ))}
          </ul>
        </>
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
    <li className="surface relative grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 p-3 sm:grid-cols-[auto_minmax(0,1fr)_auto] transition-colors hover:border-stone-300 focus-within:ring-2 focus-within:ring-brand-600 sm:p-5">
      <ProductImage
        image={order.first_item?.image ?? null}
        size="thumb"
        className="size-14 rounded-lg sm:size-16"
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
        <p className="line-clamp-2 text-sm text-stone-700">
          {order.first_item && productName(order.first_item, i18n.language)}
          {order.item_count > 1 && (
            <span className="text-stone-500">
              {" "}
              · {t("orders.items", { count: order.item_count })}
            </span>
          )}
        </p>
        <p className="text-xs text-stone-600">
          {t("orders.placedOn", { date: formatDateTime(order.placed_at, lang, { bs: true }) })} ·{" "}
          {t("orders.from", { seller: order.seller_name })}
        </p>
        {order.payment_due && (
          <p className="text-sm font-medium text-pretty text-amber-900">
            {t("orders.pay.before", {
              method: t(`checkout.payment.${order.payment_due.method}`),
              time: formatTime(order.payment_due.pay_by, lang),
            })}
          </p>
        )}
      </div>
      <div className="col-span-full flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-2 sm:col-span-1 sm:flex-col sm:items-end sm:justify-start sm:border-0 sm:pt-0">
        <p className="money font-semibold">{formatNpr(order.total_paisa, lang)}</p>
        {/* Real buttons sit above the row link's overlay, so they get their own click. */}
        {order.payment_due ? (
          <div className="relative z-10">
            <PayButton order={order} due={order.payment_due} />
          </div>
        ) : orderPriority(order.status) < 2 ? (
          <span className="btn-primary" aria-hidden="true">
            {t(order.status === "PAYMENT_PENDING" ? "orders.view" : "home.yours.track")}
          </span>
        ) : (
          <div className="relative z-10">
            <BuyAgainButton order={order} />
          </div>
        )}
      </div>
    </li>
  );
}

function TrackLink() {
  const { t } = useTranslation();
  return (
    <Link to="/track" className="font-medium text-brand-700 underline">
      {t("track.link")}
    </Link>
  );
}
