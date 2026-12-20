import { productName } from "../../lib/productName";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { formatNpr } from "../../lib/money";
import { cartErrorKey } from "../cart/errors";
import { ProductCard } from "../catalog/ProductCard";
import { useStockAlert, useToggleSaved, useWishlist } from "./api";

/** Saved products, with what changed since saving (M6). */
export function WishlistPage() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const wishlist = useWishlist();
  const toggle = useToggleSaved();
  const alert = useStockAlert();

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h1 className="text-[1.85rem] leading-tight font-semibold sm:text-4xl">
          {t("wishlist.title")}
        </h1>
        <details className="max-w-[65ch] text-sm text-stone-600">
          <summary className="cursor-pointer py-3 font-medium text-brand-700">
            {t("wishlist.alertHelp")}
          </summary>
          {t("wishlist.intro")}
        </details>
      </div>
      {wishlist.isPending ? (
        <div aria-busy="true" className="h-40 animate-pulse rounded-xl bg-stone-200">
          <p className="sr-only">{t("common.loading")}</p>
        </div>
      ) : wishlist.isError ? (
        <p role="alert" className="text-red-700">
          {t(cartErrorKey(wishlist.error))}
        </p>
      ) : wishlist.data.items.length === 0 ? (
        <div className="surface space-y-3 px-6 py-10 text-center text-stone-700">
          <p>{t("wishlist.empty")}</p>
          <Link to="/products" className="btn-primary">
            {t("catalog.allProducts")}
          </Link>
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4">
          {wishlist.data.items.map((item) => {
            const now = item.product.best_price_paisa;
            const then = item.price_at_add_paisa;
            const note =
              now != null && then != null && now < then
                ? t("wishlist.droppedFrom", { price: formatNpr(then, lang) })
                : undefined;
            return (
              <ProductCard
                key={item.product.slug}
                product={item.product}
                note={note}
                footer={
                  <>
                    <label className="flex items-center gap-2 text-sm text-stone-700">
                      <input
                        type="checkbox"
                        checked={item.wants_stock_alert}
                        onChange={(e) =>
                          alert.mutate({ slug: item.product.slug, wanted: e.target.checked })
                        }
                      />
                      {t("wishlist.stockAlert")}
                    </label>
                    <button
                      type="button"
                      onClick={() => toggle.mutate({ slug: item.product.slug, saved: true })}
                      className="min-h-11 self-start text-sm text-stone-600 underline hover:text-madder-700"
                      aria-label={t("wishlist.removeNamed", {
                        name: productName(item.product, i18n.language),
                      })}
                    >
                      {t("wishlist.remove")}
                    </button>
                  </>
                }
              />
            );
          })}
        </ul>
      )}
    </div>
  );
}
