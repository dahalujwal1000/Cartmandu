import { useTranslation } from "react-i18next";
import { BuyAgainNotice } from "./BuyAgainNotice";
import { Link } from "react-router-dom";

import { type CartItem, type CartSellerGroup } from "../../api/client";
import { formatNpr, formatNumber } from "../../lib/money";
import { ProductImage } from "../catalog/ProductImage";
import { useCart, useRemoveCartItem, useUpdateCartItem } from "./api";
import { cartErrorKey } from "./errors";

export function CartPage() {
  const { t, i18n } = useTranslation();
  const cart = useCart();
  const lang = i18n.language;

  if (cart.isPending) {
    return (
      <div aria-busy="true" className="space-y-3">
        <div className="h-8 w-40 animate-pulse rounded bg-stone-200" />
        <div className="h-28 animate-pulse rounded-xl bg-stone-200" />
        <p className="sr-only">{t("common.loading")}</p>
      </div>
    );
  }

  if (cart.isError) {
    return (
      <div className="space-y-3 text-center">
        <p role="alert">{t(cartErrorKey(cart.error))}</p>
        <button type="button" onClick={() => void cart.refetch()} className="btn-secondary">
          {t("catalog.retry")}
        </button>
      </div>
    );
  }

  const data = cart.data;
  if (data.groups.length === 0) {
    return (
      <div className="mx-auto max-w-md space-y-4 py-12 text-center">
        <h1 className="text-3xl font-semibold">{t("cart.title")}</h1>
        <BuyAgainNotice />
        <p className="text-pretty text-stone-600">{t("cart.empty")}</p>
        <Link to="/products" className="btn-primary">
          {t("cart.browse")}
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h1 className="text-[1.85rem] leading-tight font-semibold sm:text-4xl">
        {t("cart.title")}{" "}
        <span className="font-sans text-base font-normal text-stone-600">
          {t("cart.itemCount", { count: data.item_count })}
        </span>
      </h1>
      <BuyAgainNotice />

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem] lg:items-start">
        <div className="space-y-4">
          {data.groups.map((group) => (
            <SellerGroup key={group.seller_id} group={group} />
          ))}
        </div>

        <aside
          aria-labelledby="summary-heading"
          className="surface space-y-3 p-5 lg:sticky lg:top-6"
        >
          <h2 id="summary-heading" className="text-lg font-semibold">
            {t("cart.summary")}
          </h2>
          <dl className="space-y-1.5 text-sm [&_dd]:money">
            <div className="flex justify-between">
              <dt>{t("cart.subtotal")}</dt>
              <dd>{formatNpr(data.subtotal_paisa, lang)}</dd>
            </div>
            <div className="flex justify-between">
              <dt>{t("cart.delivery")}</dt>
              <dd>{formatNpr(data.delivery_fee_paisa, lang)}</dd>
            </div>
            <div className="flex justify-between border-t border-stone-200 pt-2.5 text-lg font-semibold">
              <dt>{t("cart.total")}</dt>
              <dd>{formatNpr(data.total_paisa, lang)}</dd>
            </div>
          </dl>
          <p className="text-xs text-stone-600">{t("cart.deliveryNote")}</p>
          {data.can_checkout ? (
            <Link to="/checkout" className="btn-primary w-full">
              {t("cart.checkout")}
            </Link>
          ) : (
            <p role="status" className="rounded-lg bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
              {t("cart.fixIssues")}
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}

function SellerGroup({ group }: { group: CartSellerGroup }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;

  return (
    <section aria-label={t("cart.fromSeller", { seller: group.seller_name })} className="surface">
      <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-stone-200 px-4 py-3 sm:px-5">
        <p className="font-semibold">
          {group.seller_name}
          {group.seller_verified && (
            <span className="ml-2 text-xs font-medium whitespace-nowrap text-stone-500">
              {t("catalog.verifiedSeller")}
            </span>
          )}
        </p>
        {group.ships_from_district && (
          <p className="text-xs text-stone-600">
            {t("cart.shipsFrom", { district: group.ships_from_district })}
          </p>
        )}
      </header>
      <ul className="divide-y divide-stone-100">
        {group.items.map((item) => (
          <CartLine key={item.id} item={item} />
        ))}
      </ul>
      <footer className="flex flex-wrap justify-between gap-x-4 gap-y-1 rounded-b-xl border-t border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-700 sm:px-5">
        <span>
          {group.delivery_fee_paisa > 0
            ? t("catalog.deliveryFee", { fee: formatNpr(group.delivery_fee_paisa, lang) })
            : t("cart.freeDelivery")}
        </span>
        <span>
          <span className="text-stone-500">{t("cart.subtotal")} </span>
          <span className="money font-medium text-stone-900">
            {formatNpr(group.subtotal_paisa, lang)}
          </span>
        </span>
      </footer>
    </section>
  );
}

const ISSUE_KEYS = {
  unavailable: "cart.issues.unavailable",
  out_of_stock: "cart.issues.outOfStock",
  exceeds_stock: "cart.issues.exceedsStock",
} as const;

function CartLine({ item }: { item: CartItem }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const update = useUpdateCartItem();
  const remove = useRemoveCartItem();
  const busy = update.isPending || remove.isPending;
  const error = update.error ?? remove.error;
  // Keep the current quantity selectable even when stock has fallen below it.
  const choices = Math.max(item.max_quantity, item.quantity);
  const attrs = Object.entries(item.variant_attributes);
  const quantityId = `qty-${item.id}`;

  return (
    <li className="flex gap-3 p-4 sm:gap-4 sm:px-5" aria-busy={busy || undefined}>
      <Link to={`/products/${item.product_slug}`} className="shrink-0">
        <ProductImage image={item.image} size="thumb" className="h-20 w-20 rounded-lg" />
      </Link>
      <div className="min-w-0 flex-1 space-y-1">
        <Link
          to={`/products/${item.product_slug}`}
          className="line-clamp-2 font-medium text-stone-900 hover:underline"
        >
          {item.name_en}
        </Link>
        {attrs.length > 0 && (
          <p className="text-xs text-stone-600">{attrs.map(([k, v]) => `${k}: ${v}`).join(", ")}</p>
        )}
        <p className="text-sm text-stone-700">
          {formatNpr(item.unit_price_paisa, lang)}
          {item.cod_available && (
            <span className="text-xs text-stone-500"> · {t("catalog.cod")}</span>
          )}
        </p>
        {item.issue && (
          <p className="text-sm font-medium text-amber-800">
            {t(ISSUE_KEYS[item.issue], { count: item.max_quantity })}
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {t(cartErrorKey(error))}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1">
          {item.issue !== "unavailable" && item.issue !== "out_of_stock" && (
            <>
              <label htmlFor={quantityId} className="text-sm text-stone-700">
                {t("cart.quantity")}
              </label>
              <select
                id={quantityId}
                value={item.quantity}
                disabled={busy}
                onChange={(e) =>
                  update.mutate({ itemId: item.id, quantity: Number(e.target.value) })
                }
                className="field w-auto min-w-16 px-2 disabled:opacity-60"
              >
                {Array.from({ length: choices }, (_, n) => n + 1).map((n) => (
                  <option key={n} value={n} disabled={n > item.max_quantity}>
                    {formatNumber(n, lang)}
                  </option>
                ))}
              </select>
            </>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => remove.mutate(item.id)}
            aria-label={t("cart.removeItem", { name: item.name_en })}
            className="inline-flex min-h-11 items-center px-1 text-sm text-stone-600 underline hover:text-red-700 disabled:opacity-60"
          >
            {t("cart.remove")}
          </button>
        </div>
      </div>
      <p className="money shrink-0 font-semibold">{formatNpr(item.line_total_paisa, lang)}</p>
    </li>
  );
}
