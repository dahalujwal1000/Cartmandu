import { useTranslation } from "react-i18next";
import { BuyAgainNotice } from "./BuyAgainNotice";
import { Link } from "react-router-dom";

import { type CartItem, type CartSellerGroup, type SavedCartItem } from "../../api/client";
import { formatNpr, formatNumber } from "../../lib/money";
import { ProductImage } from "../catalog/ProductImage";
import {
  useCart,
  useMoveToCart,
  useRemoveCartItem,
  useRemoveSaved,
  useSaveForLater,
  useUpdateCartItem,
} from "./api";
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
  const saved = data.saved ?? [];
  if (data.groups.length === 0) {
    return (
      <div className="space-y-8">
        <div className="mx-auto max-w-md space-y-4 py-12 text-center">
          <h1 className="text-3xl font-semibold">{t("cart.title")}</h1>
          <BuyAgainNotice />
          <p className="text-pretty text-stone-600">{t("cart.empty")}</p>
          <Link to="/products" className="btn-primary">
            {t("cart.browse")}
          </Link>
        </div>
        {saved.length > 0 && <SavedList saved={saved} />}
      </div>
    );
  }
  const lines = data.groups.flatMap((g) => g.items);
  const noneTicked = lines.every((i) => i.selected === false);

  return (
    <div className="space-y-6">
      <h1 className="text-[1.85rem] leading-tight font-semibold sm:text-4xl">
        {t("cart.title")}{" "}
        <span className="font-sans text-base font-normal text-stone-600">
          {t("cart.itemCount", { count: data.item_count })}
        </span>
      </h1>
      <BuyAgainNotice />
      {data.can_checkout && lines.length > 1 && (
        <a
          className="surface flex min-h-12 items-center justify-between gap-3 px-4 font-semibold text-brand-700 lg:hidden"
          href="#summary-heading"
        >
          {t("cart.summary")} <span>{formatNpr(data.total_paisa, lang)} ↓</span>
        </a>
      )}
      <div className="grid gap-6 lg:grid-cols-[1fr_20rem] lg:items-start">
        <div className="space-y-4">
          <SelectAll lines={lines} />
          {data.groups.map((group) => (
            <SellerGroup key={group.seller_id} group={group} />
          ))}
          {saved.length > 0 && <SavedList saved={saved} />}
        </div>

        <aside
          aria-labelledby="summary-heading"
          className="surface space-y-3 p-5 lg:sticky lg:top-24"
        >
          <h2 id="summary-heading" className="scroll-mt-28 text-lg font-semibold">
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
              <dt>{t("shopUI.estimated")}</dt>
              <dd>{formatNpr(data.total_paisa, lang)}</dd>
            </div>
          </dl>
          <p className="text-sm text-stone-600">{t("cart.deliveryNote")}</p>
          {data.can_checkout ? (
            <div className="max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:z-30 max-sm:border-t max-sm:border-stone-200 max-sm:bg-white max-sm:px-4 max-sm:pt-3 max-sm:pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
              <Link to="/checkout" className="btn-primary w-full gap-2">
                {t("cart.checkout")}{" "}
                <span aria-hidden="true" className="sm:hidden">
                  · {formatNpr(data.total_paisa, lang)}
                </span>
              </Link>
            </div>
          ) : (
            <p role="status" className="rounded-lg bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
              {t(noneTicked ? "cart.tickOne" : "cart.fixIssues")}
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

/** Tick or untick every line at once (N11). */
function SelectAll({ lines }: { lines: CartItem[] }) {
  const { t, i18n } = useTranslation();
  const update = useUpdateCartItem();
  const all = lines.every((i) => i.selected !== false);
  return (
    <label className="surface flex min-h-11 items-center gap-3 px-4 py-2 text-sm font-medium sm:px-5">
      <input
        type="checkbox"
        checked={all}
        disabled={update.isPending}
        onChange={() => {
          for (const item of lines) {
            if ((item.selected !== false) === all) {
              update.mutate({ itemId: item.id, selected: !all });
            }
          }
        }}
        className="h-5 w-5 accent-brand-700"
      />
      {t("cart.selectAll", { n: formatNumber(lines.length, i18n.language) })}
    </label>
  );
}

function CartLine({ item }: { item: CartItem }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const update = useUpdateCartItem();
  const remove = useRemoveCartItem();
  const save = useSaveForLater();
  const busy = update.isPending || remove.isPending || save.isPending;
  const error = update.error ?? remove.error ?? save.error;
  const ticked = item.selected !== false;
  // Keep the current quantity selectable even when stock has fallen below it.
  const choices = Math.max(item.max_quantity, item.quantity);
  const attrs = Object.entries(item.variant_attributes);
  const quantityId = `qty-${item.id}`;

  return (
    <li
      className="grid grid-cols-[auto_3.5rem_minmax(0,1fr)] gap-2 p-3 sm:flex sm:gap-4 sm:p-5"
      aria-busy={busy || undefined}
    >
      <input
        type="checkbox"
        checked={ticked}
        disabled={busy}
        onChange={() => update.mutate({ itemId: item.id, selected: !ticked })}
        aria-label={t("cart.include", { name: item.name_en })}
        className="mt-4 sm:mt-7 h-5 w-5 shrink-0 accent-brand-700"
      />
      <Link to={`/products/${item.product_slug}`} className="shrink-0">
        <ProductImage image={item.image} size="thumb" className="size-14 sm:size-20 rounded-lg" />
      </Link>
      <div className="min-w-0 flex-1 space-y-1 max-sm:contents">
        <div className="min-w-0 space-y-1">
          <Link
            to={`/products/${item.product_slug}`}
            className="line-clamp-2 font-medium text-stone-900 hover:underline"
          >
            {item.name_en}
          </Link>
          {attrs.length > 0 && (
            <p className="text-xs text-stone-600">
              {attrs.map(([k, v]) => `${k}: ${v}`).join(", ")}
            </p>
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
        </div>
        <div className="col-span-full flex flex-wrap items-center gap-x-2 gap-y-1 pt-1">
          {item.issue !== "unavailable" && item.issue !== "out_of_stock" && (
            <>
              <label htmlFor={quantityId} className="max-sm:sr-only text-sm text-stone-700">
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
          <button
            type="button"
            disabled={busy}
            onClick={() => save.mutate(item.id)}
            aria-label={t("cart.saveLabel", { name: item.name_en })}
            className="inline-flex min-h-11 items-center px-1 text-sm text-stone-600 underline hover:text-brand-800 disabled:opacity-60"
          >
            {t("cart.save")}
          </button>
        </div>
      </div>
      <p
        className={`money col-span-full text-right shrink-0 font-semibold ${ticked ? "" : "text-stone-400"}`}
      >
        {formatNpr(item.line_total_paisa, lang)}
      </p>
    </li>
  );
}

/** Lines saved for later (N11): under the cart, out of checkout, one tap from coming back. */
function SavedList({ saved }: { saved: SavedCartItem[] }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const move = useMoveToCart();
  const remove = useRemoveSaved();
  const busy = move.isPending || remove.isPending;
  const error = move.error ?? remove.error;

  return (
    <section aria-labelledby="saved-heading" className="surface" aria-busy={busy || undefined}>
      <h2 id="saved-heading" className="border-b border-stone-200 px-4 py-3 font-semibold sm:px-5">
        {t("cart.saved", { n: formatNumber(saved.length, lang) })}
      </h2>
      {error && (
        <p role="alert" className="px-4 pt-3 text-sm text-red-700 sm:px-5">
          {t(cartErrorKey(error))}
        </p>
      )}
      <ul className="divide-y divide-stone-100">
        {saved.map((s) => (
          <li key={s.id} className="flex gap-3 p-4 sm:gap-4 sm:px-5">
            <Link to={`/products/${s.product_slug}`} className="shrink-0">
              <ProductImage image={s.image} size="thumb" className="h-16 w-16 rounded-lg" />
            </Link>
            <div className="min-w-0 flex-1 space-y-1">
              <Link
                to={`/products/${s.product_slug}`}
                className="line-clamp-2 font-medium text-stone-900 hover:underline"
              >
                {s.name_en}
              </Link>
              <p className="text-sm text-stone-700">
                {t("cart.savedLine", {
                  price: formatNpr(s.unit_price_paisa, lang),
                  n: formatNumber(s.quantity, lang),
                })}
              </p>
              {!s.available && (
                <p className="text-sm font-medium text-amber-800">{t("cart.savedUnavailable")}</p>
              )}
              <div className="flex flex-wrap items-center gap-x-3">
                <button
                  type="button"
                  disabled={busy || !s.available}
                  onClick={() => move.mutate(s.id)}
                  aria-label={t("cart.moveLabel", { name: s.name_en })}
                  className="inline-flex min-h-11 items-center px-1 text-sm font-semibold text-brand-700 underline disabled:opacity-60"
                >
                  {t("cart.move")}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => remove.mutate(s.id)}
                  aria-label={t("cart.removeSavedLabel", { name: s.name_en })}
                  className="inline-flex min-h-11 items-center px-1 text-sm text-stone-600 underline hover:text-red-700 disabled:opacity-60"
                >
                  {t("cart.remove")}
                </button>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
