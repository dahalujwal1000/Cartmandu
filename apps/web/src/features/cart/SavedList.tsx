import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { SavedCartItem } from "../../api/client";
import { formatNpr, formatNumber } from "../../lib/money";
import { productName } from "../../lib/productName";
import { ProductImage } from "../catalog/ProductImage";
import { useMoveToCart, useRemoveSaved } from "./api";
import { cartErrorKey } from "./errors";

/** Lines saved for later (N11): under the cart, out of checkout, one tap from coming back. */
export function SavedList({ saved }: { saved: SavedCartItem[] }) {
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
                {productName(s, lang)}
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
                  aria-label={t("cart.moveLabel", { name: productName(s, lang) })}
                  className="inline-flex min-h-11 items-center px-1 text-sm font-semibold text-brand-700 underline disabled:opacity-60"
                >
                  {t("cart.move")}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => remove.mutate(s.id)}
                  aria-label={t("cart.removeSavedLabel", { name: productName(s, lang) })}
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
