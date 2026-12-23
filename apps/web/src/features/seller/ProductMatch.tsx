import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { ProductSummary } from "../../api/client";
import { formatNpr } from "../../lib/money";
import { productName } from "../../lib/productName";
import { ProductImage } from "../catalog/ProductImage";

/** A product that the shop has already: what it costs, and what the seller can do with it. */
export function ProductMatch({
  product,
  to,
  action,
}: {
  product: ProductSummary;
  to: string;
  action: string;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  return (
    <Link to={to} className="group flex items-center gap-3 rounded-lg py-3">
      <span aria-hidden="true" className="size-16 shrink-0 overflow-hidden rounded-lg">
        <ProductImage image={product.image} size="thumb" className="h-full w-full" />
      </span>
      <span className="min-w-0 flex-1 sm:flex sm:items-center sm:justify-between sm:gap-4">
        <span className="block min-w-0">
          <span className="line-clamp-2 font-medium text-stone-900">
            {productName(product, lang)}
          </span>{" "}
          <span className="block text-sm text-stone-600">
            {product.best_price_paisa != null
              ? `${t("seller.sellToo.from", { price: formatNpr(product.best_price_paisa, lang) })} · ${t("catalog.sellers", { count: product.offer_count })}`
              : t("catalog.outOfStock")}
          </span>{" "}
        </span>
        <span className="shrink-0 text-sm font-semibold text-brand-700 underline underline-offset-4 group-hover:text-brand-800">
          {action}
        </span>
      </span>
    </Link>
  );
}
