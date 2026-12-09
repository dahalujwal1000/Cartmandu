import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { ProductSummary } from "../../api/client";
import { discountPercent, formatNpr } from "../../lib/money";
import { categoryName } from "./api";
import { ProductImage } from "./ProductImage";

/** The photo leads; the card has no box of its own, only the image's rounded frame.
 * `note` is a short line under the details, such as why the product is recommended. */
export function ProductCard({ product, note }: { product: ProductSummary; note?: string }) {
  const { t, i18n } = useTranslation();
  const price = product.best_price_paisa;
  const off = price != null ? discountPercent(price, product.mrp_paisa) : null;

  return (
    <li className="group relative flex flex-col rounded-xl focus-within:ring-2 focus-within:ring-brand-600 focus-within:ring-offset-4 focus-within:ring-offset-stone-50">
      <div className="overflow-hidden rounded-xl bg-stone-100">
        <ProductImage
          image={product.image}
          size="thumb"
          className="aspect-square w-full transition-transform duration-500 ease-out group-hover:scale-[1.03]"
        />
      </div>
      <div className="flex flex-1 flex-col pt-3">
        <p className="text-[0.8rem] text-stone-500">
          {categoryName(product.category, i18n.language)}
        </p>
        <h3 className="mt-0.5 line-clamp-2 text-[0.95rem] leading-snug font-medium text-balance text-stone-900">
          {/* The whole card is clickable through this link's ::after overlay. */}
          <Link
            to={`/products/${product.slug}`}
            className="after:absolute after:inset-0 focus:outline-none"
          >
            {product.name_en}
          </Link>
        </h3>
        <div className="mt-auto pt-2">
          {price != null ? (
            <p className="flex flex-wrap items-baseline gap-x-2">
              <span className="money text-[1.05rem] font-semibold text-stone-900">
                {formatNpr(price, i18n.language)}
              </span>
              {off != null && product.mrp_paisa != null && (
                <>
                  <span className="text-xs text-stone-500">
                    {t("catalog.mrp")} <s>{formatNpr(product.mrp_paisa, i18n.language)}</s>
                  </span>
                  <span className="text-xs font-semibold text-madder-700">
                    {t("catalog.percentOff", { percent: off })}
                  </span>
                </>
              )}
            </p>
          ) : (
            <p className="text-sm text-stone-500">{t("catalog.unavailable")}</p>
          )}
          <p className="mt-0.5 text-[0.8rem] text-stone-500">
            {product.in_stock
              ? t("catalog.sellers", { count: product.offer_count })
              : t("catalog.outOfStock")}
            {product.cod_available && product.in_stock && ` · ${t("catalog.cod")}`}
          </p>
          {note && <p className="mt-1 text-[0.8rem] font-medium text-brand-700">{note}</p>}
        </div>
      </div>
    </li>
  );
}
