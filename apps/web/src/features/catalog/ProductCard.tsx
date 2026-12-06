import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { ProductSummary } from "../../api/client";
import { discountPercent, formatNpr } from "../../lib/money";
import { categoryName } from "./api";
import { ProductImage } from "./ProductImage";

export function ProductCard({ product }: { product: ProductSummary }) {
  const { t, i18n } = useTranslation();
  const price = product.best_price_paisa;
  const off = price != null ? discountPercent(price, product.mrp_paisa) : null;

  return (
    <li className="group relative flex flex-col overflow-hidden rounded-lg border border-stone-200 bg-white transition-shadow hover:shadow-md focus-within:ring-2 focus-within:ring-brand-600">
      <ProductImage image={product.image} size="thumb" className="aspect-square w-full" />
      <div className="flex flex-1 flex-col gap-1 p-3">
        <p className="text-xs text-stone-500">{categoryName(product.category, i18n.language)}</p>
        <h3 className="line-clamp-2 text-sm font-medium text-stone-900">
          {/* The whole card is clickable through this link's ::after overlay. */}
          <Link
            to={`/products/${product.slug}`}
            className="after:absolute after:inset-0 focus:outline-none"
          >
            {product.name_en}
          </Link>
        </h3>
        <div className="mt-auto pt-1">
          {price != null ? (
            <p className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-semibold text-stone-900">
                {formatNpr(price, i18n.language)}
              </span>
              {off != null && product.mrp_paisa != null && (
                <>
                  <s className="text-xs text-stone-500">
                    {formatNpr(product.mrp_paisa, i18n.language)}
                  </s>
                  <span className="text-xs font-medium text-brand-700">
                    {t("catalog.percentOff", { percent: off })}
                  </span>
                </>
              )}
            </p>
          ) : (
            <p className="text-sm text-stone-500">{t("catalog.unavailable")}</p>
          )}
          <p className="mt-1 text-xs text-stone-500">
            {product.in_stock
              ? t("catalog.sellers", { count: product.offer_count })
              : t("catalog.outOfStock")}
            {product.cod_available && product.in_stock && ` · ${t("catalog.cod")}`}
          </p>
        </div>
      </div>
    </li>
  );
}
