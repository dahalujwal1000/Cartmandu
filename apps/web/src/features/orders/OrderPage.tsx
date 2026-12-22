import { useState, useEffect } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";

import type { OrderDetail, OrderStatus } from "../../api/client";
import { Box, Loading, TitleBox } from "../../components/Skeletons";
import { formatDateTime } from "../../lib/dates";
import { BuyAgainButton } from "./BuyAgainButton";
import { formatNpr, formatNumber } from "../../lib/money";
import { productName } from "../../lib/productName";
import { useCurrentUser } from "../auth/api";
import { cartErrorKey } from "../cart/errors";
import { ProductImage } from "../catalog/ProductImage";
import { AddressSummary } from "../checkout/AddressSummary";
import { PickupSummary } from "../checkout/pickup";
import { ChatButton } from "../chat/ChatButton";
import { AfterDelivery } from "./AfterDelivery";
import { useOrder } from "./api";
import { CancelOrder } from "./CancelOrder";
import { OrderProgress } from "./OrderProgress";
import { OrderStatusBadge } from "./OrderStatusBadge";
import { PayPanel } from "./PayNow";
import { usePageTitle } from "../../hooks/usePageTitle";

// Nothing was paid for these, so there is nothing to give a receipt for.
const NO_RECEIPT: OrderStatus[] = ["PAYMENT_PENDING", "CANCELLED"];

export function OrderPage() {
  const { t } = useTranslation();
  const { orderId = "" } = useParams();
  const order = useOrder(orderId);
  usePageTitle(order.data ? t("orders.number", { number: order.data.number }) : undefined);

  if (order.isPending) {
    return (
      <Loading className="space-y-6">
        <div className="space-y-2 pt-13">
          <TitleBox className="w-72" />
          <Box className="h-5 w-80 max-w-full rounded" />
          <Box className="h-11 w-60 rounded-lg" />
        </div>
        <div className="grid gap-6 lg:grid-cols-[1fr_21rem] lg:items-start">
          <div className="space-y-6">
            <Box className="h-60 rounded-xl" />
            <Box className="h-36 rounded-xl" />
          </div>
          <Box className="h-60 rounded-xl" />
        </div>
      </Loading>
    );
  }
  if (order.isError) {
    return (
      <div className="space-y-3 py-10 text-center">
        <p role="alert">{t(cartErrorKey(order.error))}</p>
        <Link to="/orders" className="text-brand-700 underline">
          {t("orders.back")}
        </Link>
      </div>
    );
  }
  return <OrderView order={order.data} />;
}

function DeliveryCodeNote({ expires }: { expires?: string | null }) {
  const { t } = useTranslation();
  const [now, setNow] = useState(Date.now);
  const remaining = expires ? Date.parse(expires) - now : Infinity;
  useEffect(() => {
    if (!Number.isFinite(remaining) || remaining <= 0) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.min(remaining, 60000));
    return () => clearTimeout(timer);
  }, [remaining]);
  return (
    <p className="max-w-xl text-pretty text-brand-100">
      {t(remaining <= 0 ? "shopUI.buyerExpired" : "orders.atDoorNote")}
    </p>
  );
}

function OrderView({ order }: { order: OrderDetail }) {
  const { t, i18n } = useTranslation();
  const user = useCurrentUser();
  const lang = i18n.language;
  const prepaid = order.payment_method !== "cod";
  const closed = order.status === "CANCELLED" || order.status === "REFUNDED";
  const canRate = order.status === "COMPLETED" && user.data?.role === "buyer";

  const cashDue = order.total_paisa - order.deposit_paisa;
  const atDoor = order.status === "DELIVERED_AWAITING_OTP";

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Link
          to="/orders"
          className="inline-flex min-h-11 items-center text-sm font-medium text-brand-700 hover:underline"
        >
          {t("orders.back")}
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-[1.85rem] leading-tight font-semibold sm:text-4xl">
            {t("orders.number", { number: order.number })}
          </h1>
          <OrderStatusBadge status={order.status} />
        </div>
        <p className="text-sm text-stone-600">
          {t("orders.placedOn", { date: formatDateTime(order.placed_at, lang, { bs: true }) })} ·{" "}
          {t("orders.from", { seller: order.seller_name })}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <BuyAgainButton order={order} />
          <ChatButton body={{ order_id: order.id }} seller={order.seller_name} />
        </div>
      </div>

      <PayPanel order={order} />

      {atDoor && (
        // The peak of the whole journey: the rider is here and the code releases the money.
        <section
          role="status"
          aria-labelledby="door-heading"
          className="overflow-hidden rounded-2xl bg-brand-900 text-white"
        >
          <div className="space-y-3 px-5 py-6 sm:px-8 sm:py-7">
            <h2
              id="door-heading"
              className="text-[1.75rem] leading-tight font-semibold sm:text-4xl"
            >
              {t("orders.atDoorTitle")}
            </h2>
            {!prepaid && (
              <p className="font-display text-2xl font-semibold text-brass-300">
                {t("orders.atDoorCash", { amount: formatNpr(cashDue, lang) })}
              </p>
            )}
            <DeliveryCodeNote expires={order.delivery_code_expires_at} />
          </div>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_21rem] lg:items-start">
        <div className="min-w-0 space-y-6">
          {closed && <ClosedNote order={order} />}
          {!closed && <OrderProgress order={order} />}

          <section aria-labelledby="items-heading" className="surface">
            <h2
              id="items-heading"
              className="border-b border-stone-200 px-4 py-3 text-lg font-semibold sm:px-6"
            >
              {t("orders.items")}
            </h2>
            <ul className="divide-y divide-stone-100">
              {order.items.map((item) => (
                <li key={item.id} className="flex gap-3 p-4 sm:px-6">
                  <Link to={`/products/${item.product_slug}`} className="shrink-0">
                    <ProductImage
                      image={item.image}
                      size="thumb"
                      className="h-16 w-16 rounded-lg"
                    />
                  </Link>
                  <div className="min-w-0 flex-1">
                    <Link
                      to={`/products/${item.product_slug}`}
                      className="line-clamp-2 font-medium hover:underline"
                    >
                      {productName(item, lang)}
                    </Link>
                    <p className="text-sm text-stone-600">
                      {formatNpr(item.unit_price_paisa, lang)} × {formatNumber(item.quantity, lang)}
                    </p>
                    {canRate && (
                      <Link
                        to={`/products/${item.product_slug}#reviews`}
                        aria-label={t("orders.rateItem", { name: productName(item, lang) })}
                        className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-700 underline"
                      >
                        {t("orders.rate")}
                      </Link>
                    )}
                  </div>
                  <p className="money shrink-0 font-semibold">
                    {formatNpr(item.line_total_paisa, lang)}
                  </p>
                </li>
              ))}
            </ul>
          </section>

          <AfterDelivery order={order} />

          <section aria-labelledby="history-heading" className="space-y-2">
            <h2 id="history-heading" className="text-lg font-semibold">
              {t("orders.history")}
            </h2>
            <ol className="space-y-3 border-l border-stone-300 pl-4">
              {[...order.events].reverse().map((event, index) => (
                <li key={`${event.at}-${index}`} className="text-sm">
                  <p className="font-medium text-stone-900">{t(`orders.status.${event.status}`)}</p>
                  <p className="text-xs text-stone-500">
                    {formatDateTime(event.at, lang)} · {t(`orders.by.${event.by}`)}
                    {event.reason && <> · {reasonText(event.reason, event.by, t)}</>}
                  </p>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-6">
          <section className="surface space-y-3 p-5">
            <dl className="space-y-1.5 text-sm [&_dd]:money">
              <div className="flex justify-between">
                <dt>{t("cart.subtotal")}</dt>
                <dd>{formatNpr(order.subtotal_paisa, lang)}</dd>
              </div>
              <div className="flex justify-between">
                <dt>{t("cart.delivery")}</dt>
                <dd>{formatNpr(order.delivery_fee_paisa, lang)}</dd>
              </div>
              {order.discount_paisa > 0 && (
                <div className="flex justify-between text-juniper-800">
                  <dt>{t("orders.couponDiscount")}</dt>
                  <dd>−{formatNpr(order.discount_paisa, lang)}</dd>
                </div>
              )}
              <div className="flex items-baseline justify-between border-t border-stone-200 pt-2.5 text-base font-semibold">
                <dt>{t("cart.total")}</dt>
                <dd className="font-display text-xl">{formatNpr(order.total_paisa, lang)}</dd>
              </div>
            </dl>
            <p className="text-sm text-stone-600">
              {t("orders.paymentMethod")}: {t(`checkout.payment.${order.payment_method}`)}
            </p>
            {!NO_RECEIPT.includes(order.status) && (
              <Link to={`/orders/${order.id}/receipt`} className="text-sm text-brand-700 underline">
                {t("docs.receiptLink")}
              </Link>
            )}
            {order.payment_method === "cod" && order.deposit_paisa > 0 && (
              <dl className="space-y-1 border-t border-stone-200 pt-2 text-sm [&_dd]:money">
                <div className="flex justify-between">
                  <dt>{t("orders.deposit")}</dt>
                  <dd>{formatNpr(order.deposit_paisa, lang)}</dd>
                </div>
                <div className="flex justify-between font-medium">
                  <dt>{t("orders.cashDue")}</dt>
                  <dd>{formatNpr(order.total_paisa - order.deposit_paisa, lang)}</dd>
                </div>
              </dl>
            )}
          </section>
          <section className="surface space-y-1 p-5">
            <h2 className="font-sans text-sm font-semibold tracking-normal text-stone-600">
              {t("orders.deliverTo")}
            </h2>
            <AddressSummary address={order.address} />
            {order.address.pickup_point && (
              <div className="pt-3">
                <PickupSummary
                  point={order.address.pickup_point}
                  heading={t("checkout.pickup.at")}
                />
              </div>
            )}
          </section>
          {order.is_gift && (
            <section aria-labelledby="gift-heading" className="surface space-y-2 p-5">
              <h2
                id="gift-heading"
                className="font-sans text-sm font-semibold tracking-normal text-stone-600"
              >
                {t("orders.gift.heading")}
              </h2>
              {order.gift_message ? (
                <p className="whitespace-pre-line">{order.gift_message}</p>
              ) : (
                <p className="text-sm text-stone-600">{t("orders.gift.noMessage")}</p>
              )}
              <Link
                to={`/orders/${order.id}/gift-slip`}
                className="inline-block text-sm text-brand-700 underline"
              >
                {t("orders.gift.slipLink")}
              </Link>
            </section>
          )}
          {order.can_cancel && <CancelOrder orderId={order.id} />}
        </aside>
      </div>
    </div>
  );
}

/** System reasons are codes; show them in words. A person's own reason is shown as written. */
function reasonText(reason: string, by: string, t: TFunction): string {
  if (by === "buyer") return t(`orders.after.reason.${reason}`, { defaultValue: reason });
  return by === "system" ? t(`orders.reasons.${reason}`, { defaultValue: reason }) : reason;
}

/** A cancelled or refunded order: what happened to the money, in one or two sentences. */
function ClosedNote({ order }: { order: OrderDetail }) {
  const { t, i18n } = useTranslation();
  const refund = order.refund;
  let text: string;
  if (refund) {
    text = t(`orders.refund.${refund.state}`, {
      amount: formatNpr(refund.amount_paisa, i18n.language),
      method: t(`checkout.payment.${refund.method}`, { defaultValue: refund.method }),
    });
  } else {
    text = t(order.status === "REFUNDED" ? "orders.refundNote" : "orders.cancelledNote");
  }
  const cash = order.cash_refund_paisa ?? 0;
  return (
    <p role="status" className="surface p-4 text-pretty text-stone-800 sm:px-6">
      {text}
      {cash > 0 && (
        <span className="mt-1 block">
          {t("orders.after.cashBack", { amount: formatNpr(cash, i18n.language) })}
        </span>
      )}
    </p>
  );
}
