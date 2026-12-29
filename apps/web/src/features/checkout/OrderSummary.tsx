import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { Cart, CheckoutQuote } from "../../api/client";
import { OptionText } from "../../components/OptionText";
import { formatNpr, formatNumber } from "../../lib/money";
import { productName } from "../../lib/productName";
import { tickedCount, tickedItems } from "../cart/ticked";

/** What is being bought, beside the steps on wide screens. Delivery is priced at review. */
export function OrderAside({ cart, quote }: { cart: Cart; quote: CheckoutQuote | undefined }) {
  const { t } = useTranslation();

  return (
    <aside
      aria-labelledby="order-heading"
      className="surface hidden space-y-3 p-5 lg:sticky lg:top-24 lg:block"
    >
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="order-heading" className="text-lg font-semibold">
          {t("cart.summary")}
        </h2>
        <Link to="/cart" className="text-sm font-medium text-brand-700 hover:underline">
          {t("checkout.editCart")}
        </Link>
      </div>
      <SummaryItems cart={cart} />
      <SummaryTotals cart={cart} quote={quote} />
      {!quote && <p className="text-xs text-stone-600">{t("checkout.deliveryAtReview")}</p>}
    </aside>
  );
}

/** Phones: the total stays in view at the top, with the items one tap away. */
export function PhoneSummary({ cart, quote }: { cart: Cart; quote: CheckoutQuote | undefined }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  return (
    <details className="surface group lg:hidden">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <span className="font-medium">
          {quote ? t("cart.summary") : t("shopUI.subtotal")}{" "}
          <span className="text-sm font-normal text-stone-600">
            {t("cart.itemCount", { count: tickedCount(cart) })}
          </span>
          {!quote && (
            <span className="block pb-2 text-xs font-normal text-stone-600">
              {t("checkout.deliveryAtReview")}
            </span>
          )}
        </span>
        <span className="flex items-center gap-2">
          <span className="money font-display text-lg font-semibold">
            {formatNpr(quote ? quote.total_paisa : cart.subtotal_paisa, lang)}
          </span>
          <svg
            viewBox="0 0 16 16"
            className="h-4 w-4 text-stone-500 transition-transform group-open:rotate-180"
            fill="none"
            aria-hidden="true"
          >
            <path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </span>
      </summary>
      <div className="space-y-3 border-t border-stone-200 px-4 py-3">
        <SummaryItems cart={cart} />
        <SummaryTotals cart={cart} quote={quote} />
      </div>
    </details>
  );
}

function SummaryItems({ cart }: { cart: Cart }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const items = tickedItems(cart);
  const others = cart.groups.some((group) => group.items.some((i) => !items.includes(i)));
  return (
    <>
      <ul className="space-y-2 text-sm">
        {items.map((item) => (
          <li key={item.id} className="flex justify-between gap-3">
            <span className="min-w-0 text-stone-700">
              <span className="line-clamp-2">{productName(item, lang)}</span>
              <OptionText
                attributes={item.variant_attributes}
                className="block text-xs text-stone-600"
              />
              <span className="text-xs text-stone-500">× {formatNumber(item.quantity, lang)}</span>
            </span>
            <span className="money">{formatNpr(item.line_total_paisa, lang)}</span>
          </li>
        ))}
      </ul>
      {others && <p className="text-xs text-stone-600">{t("checkout.othersStay")}</p>}
    </>
  );
}

function SummaryTotals({ cart, quote }: { cart: Cart; quote: CheckoutQuote | undefined }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  return (
    <dl className="space-y-1.5 border-t border-stone-200 pt-2.5 text-sm [&_dd]:money">
      <div className="flex justify-between">
        <dt>{t("cart.subtotal")}</dt>
        <dd>{formatNpr(quote ? quote.subtotal_paisa : cart.subtotal_paisa, lang)}</dd>
      </div>
      {quote && (
        <>
          <div className="flex justify-between">
            <dt>{t("cart.delivery")}</dt>
            <dd>{formatNpr(quote.delivery_fee_paisa, lang)}</dd>
          </div>
          <DiscountRow quote={quote} />
          <div className="flex justify-between text-base font-semibold">
            <dt>{t("cart.total")}</dt>
            <dd>{formatNpr(quote.total_paisa, lang)}</dd>
          </div>
        </>
      )}
    </dl>
  );
}

export function DiscountRow({ quote }: { quote: CheckoutQuote }) {
  const { t, i18n } = useTranslation();
  if (!quote.discount_paisa || !quote.coupon?.applied) return null;
  return (
    <div className="flex justify-between text-juniper-800">
      <dt>{t("checkout.coupon.row", { code: quote.coupon.code })}</dt>
      <dd>−{formatNpr(quote.discount_paisa, i18n.language)}</dd>
    </div>
  );
}
