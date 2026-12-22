import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router-dom";

import type { OrderStatus, SellerOrder } from "../../api/client";
import { Icon } from "../../components/icons";
import { EmptyState, PageHeader, SkeletonRows } from "../../components/Panel";
import { formatDateTime } from "../../lib/dates";
import { formatNpr, formatNumber } from "../../lib/money";
import { cartErrorKey } from "../cart/errors";
import { OrderStatusBadge } from "../orders/OrderStatusBadge";
import { OrderItems } from "./OrderItems";
import { useSellerDashboard, useSellerOrders, useShipOrder, type OrderView } from "./api";

const VIEWS: OrderView[] = ["to_ship", "failed_delivery", "on_the_way", "awaiting_payment"];
/** Queues the seller works through; the server sends the longest waiting order first. */
const WORK: (OrderView | null)[] = ["to_ship", "failed_delivery"];

/** My orders by queue, opening on what must be shipped, with a search by number or product. */
export function SellerOrdersPage() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [params, setParams] = useSearchParams();
  const wanted = params.get("view") ?? "to_ship";
  const view = VIEWS.find((v) => v === wanted) ?? null;
  const q = params.get("q") ?? "";
  const [draft, setDraft] = useState(q);
  useEffect(() => setDraft(q), [q]); // the menu and the Back button change the address too
  const [shipped, setShipped] = useState<SellerOrder | null>(null);
  const orders = useSellerOrders(view, q);
  const counts = useSellerDashboard().data?.orders;
  const items = orders.data?.pages.flatMap((page) => page.items) ?? [];

  function show(next: { view?: OrderView | "all"; q?: string }) {
    setShipped(null);
    const query = next.q ?? q;
    // A search looks through every order, whatever queue was open.
    const target = next.view ?? (next.q ? "all" : (view ?? "all"));
    setParams({ view: target, ...(query && { q: query }) });
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title={t("seller.ordersTitle")}
        lead={WORK.includes(view) && items.length > 1 ? t("seller.oldestFirst") : undefined}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label={t("seller.ordersTitle")} className="flex flex-wrap gap-2">
          {VIEWS.map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => show({ view: v })}
              className="chip"
            >
              {t(`seller.views.${v}`)}
              {counts && (
                <span className="money text-sm opacity-75">{formatNumber(counts[v], lang)}</span>
              )}
            </button>
          ))}
          <button
            type="button"
            aria-pressed={view === null}
            onClick={() => show({ view: "all" })}
            className="chip"
          >
            {t("seller.allOrders")}
          </button>
        </div>
        <form
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            show({ q: draft.trim() });
          }}
          className="flex w-full gap-2 sm:w-auto"
        >
          <input
            type="search"
            aria-label={t("seller.orderSearch")}
            placeholder={t("seller.orderSearch")}
            value={draft}
            maxLength={100}
            onChange={(event) => setDraft(event.target.value)}
            className="field min-w-0 flex-1 sm:w-64"
          />
          <button type="submit" className="btn-secondary">
            {t("seller.products.search")}
          </button>
        </form>
      </div>
      {shipped && (
        // Sticky: the order may have been far down the list, and its row is gone now.
        <div
          role="status"
          className="sticky top-20 z-10 flex items-start gap-3 rounded-xl bg-juniper-50 py-1 pr-1 pl-4 text-juniper-800 shadow-md"
        >
          <div className="min-w-0 flex-1 pt-2">
            <p>{t("seller.shipped", { number: shipped.number })}</p>
            <Link
              to={`/seller/orders/${shipped.id}/slip`}
              className="inline-flex min-h-11 items-center font-semibold underline"
            >
              {t("docs.slipLink")}
            </Link>
          </div>
          <button
            type="button"
            aria-label={t("common.close")}
            onClick={() => setShipped(null)}
            className="grid size-11 shrink-0 place-items-center rounded-lg hover:bg-juniper-100"
          >
            <Icon name="cross" />
          </button>
        </div>
      )}
      {orders.isPending ? (
        <SkeletonRows label={t("common.loading")} rows={3} />
      ) : orders.isError ? (
        <p role="alert" className="text-red-700">
          {t(cartErrorKey(orders.error))}
        </p>
      ) : items.length > 0 ? (
        <ul className="surface divide-y divide-stone-100 overflow-hidden">
          {items.map((order) => (
            <OrderRow key={order.id} order={order} onShipped={setShipped} />
          ))}
        </ul>
      ) : view === null && !q ? (
        <EmptyState title={t("seller.noOrders")} body={t("seller.noOrdersBody")} />
      ) : (
        <EmptyState
          title={t(view === "to_ship" && !q ? "seller.allShipped" : "seller.emptyView")}
          action={
            <Link to="/seller/orders?view=all" className="btn-secondary">
              {t("seller.allOrders")}
            </Link>
          }
        />
      )}
      {orders.hasNextPage && (
        <button
          type="button"
          disabled={orders.isFetchingNextPage}
          onClick={() => void orders.fetchNextPage()}
          className="btn-secondary max-sm:w-full"
        >
          {t("seller.payouts.showMore")}
        </button>
      )}
    </div>
  );
}

function OrderRow({
  order,
  onShipped,
}: {
  order: SellerOrder;
  onShipped: (order: SellerOrder) => void;
}) {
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
        <p className="money text-[1.0625rem] font-bold text-stone-900">
          {formatNpr(order.total_paisa, lang)}
        </p>
      </div>
      <OrderItems items={order.items} />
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
