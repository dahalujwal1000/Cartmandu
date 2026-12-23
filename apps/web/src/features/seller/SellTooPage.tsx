import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";

import type { ProductDetail } from "../../api/client";
import { SkeletonRows } from "../../components/Panel";
import { formatNpr } from "../../lib/money";
import { productName } from "../../lib/productName";
import { useCurrentUser } from "../auth/api";
import { useProduct } from "../catalog/api";
import { cheapestFirst } from "../catalog/offers";
import { ProductImage } from "../catalog/ProductImage";
import { sellerErrorKey } from "./errors";
import { SellTooForm } from "./SellTooForm";

/** A seller's own offer for a product that the shop has already. */
export function SellTooPage() {
  const { t } = useTranslation();
  const { slug = "" } = useParams();
  const { data: user } = useCurrentUser();
  const product = useProduct(slug);
  return (
    <div className="max-w-2xl space-y-5">
      <Link
        to="/seller/products"
        className="inline-flex min-h-11 items-center text-[0.95rem] font-medium text-brand-700 underline"
      >
        {t("seller.newProduct.back")}
      </Link>
      <div className="space-y-2">
        <h1 className="page-title">{t("catalog.sellToo")}</h1>
        <p className="page-lead">{t("seller.sellToo.lead")}</p>
      </div>
      {product.isPending && <SkeletonRows rows={1} label={t("common.loading")} />}
      {product.isError && <p role="alert">{t(sellerErrorKey(product.error))}</p>}
      {product.data && user && (
        <>
          <WhichProduct product={product.data} sellerId={user.id} />
          <SellTooForm
            product={product.data}
            sellerId={user.id}
            verified={user.seller_profile?.verification_status === "verified"}
          />
        </>
      )}
    </div>
  );
}

/** What it is, and the price to compare with: buyers see the cheapest offer first. */
function WhichProduct({ product, sellerId }: { product: ProductDetail; sellerId: string }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const others = product.variants
    .flatMap((variant) => variant.offers)
    .filter((offer) => offer.seller_id !== sellerId && offer.stock > 0);
  const best = cheapestFirst(others)[0];
  return (
    <section className="surface flex items-center gap-4 p-4">
      <span aria-hidden="true" className="size-20 shrink-0 overflow-hidden rounded-lg">
        <ProductImage image={product.images[0]} size="thumb" className="h-full w-full" />
      </span>
      <div className="min-w-0 space-y-1">
        <h2 className="font-semibold text-stone-900 wrap-anywhere">{productName(product, lang)}</h2>
        <p className="text-sm text-stone-700">
          {best ? (
            <>
              {t("seller.sellToo.cheapest", {
                price: formatNpr(best.sale_price_paisa ?? best.price_paisa, lang),
              })}
              {" + "}
              {best.delivery_fee_paisa > 0
                ? t("catalog.deliveryFee", { fee: formatNpr(best.delivery_fee_paisa, lang) })
                : t("catalog.freeDelivery")}
            </>
          ) : (
            t("seller.sellToo.noOther")
          )}
        </p>
        <Link
          to={`/products/${product.slug}`}
          className="inline-flex min-h-11 items-center text-sm font-medium text-brand-700 underline"
        >
          {t("seller.products.viewInShop")}
        </Link>
      </div>
    </section>
  );
}
