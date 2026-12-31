import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { ProductDetail } from "../../api/client";
import { sizeName } from "../../lib/options";
import { useCurrentUser } from "../auth/api";
import { hasChoice, listingLink, soldBy } from "./choice";

/** Stands where buyers have the cart: a seller can offer the product at a price of their own. */
export function SellToo({ product }: { product: ProductDetail }) {
  const { t } = useTranslation();
  const me = useCurrentUser().data;
  const { own, others } = soldBy(product.variants, me?.id ?? "");
  const sizes = own.map((variant) => sizeName(String(variant.attributes.size ?? ""), t));
  return (
    <div className="surface space-y-3 p-4 sm:p-5">
      {me?.role === "seller" && (
        <>
          <p className="text-stone-900">
            {own.length === 0
              ? t("catalog.sellTooHint")
              : hasChoice(product.variants)
                ? t("catalog.youSellSizes", { count: sizes.length, sizes: sizes.join(", ") })
                : t("catalog.youSell")}
          </p>
          <div className="flex flex-wrap gap-3 max-sm:*:grow">
            {own.length > 0 && (
              <Link to={listingLink(product.name_en)} className="btn-primary">
                {t("catalog.myListing")}
              </Link>
            )}
            {others.length > 0 && (
              <Link
                to={`/seller/products/sell/${product.slug}`}
                className={own.length > 0 ? "btn-secondary" : "btn-primary"}
              >
                {own.length > 0 ? t("catalog.sellMoreSizes") : t("catalog.sellToo")}
              </Link>
            )}
          </div>
        </>
      )}
      <p className="text-sm text-stone-600">{t("cart.errors.buyersOnly")}</p>
    </div>
  );
}
