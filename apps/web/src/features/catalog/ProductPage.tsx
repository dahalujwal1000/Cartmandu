import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";

import { ApiError, type Offer } from "../../api/client";
import { discountPercent, formatNpr } from "../../lib/money";
import { categoryName, useProduct } from "./api";
import { PriceHistoryChart } from "./PriceHistoryChart";
import { ImageCredit, ProductImage } from "./ProductImage";

export function ProductPage() {
  const { slug = "" } = useParams();
  const { t, i18n } = useTranslation();
  const query = useProduct(slug);

  if (query.isPending) {
    return (
      <div aria-busy="true" className="grid gap-6 md:grid-cols-2">
        <div className="aspect-square animate-pulse rounded-lg bg-stone-200" />
        <div className="space-y-3">
          <div className="h-8 w-3/4 animate-pulse rounded bg-stone-200" />
          <div className="h-6 w-1/3 animate-pulse rounded bg-stone-200" />
          <p className="sr-only">{t("common.loading")}</p>
        </div>
      </div>
    );
  }

  if (query.isError) {
    const notFound = query.error instanceof ApiError && query.error.problem.status === 404;
    return (
      <div className="space-y-3 text-center">
        <h1 className="text-xl font-semibold">
          {notFound ? t("catalog.productNotFound") : t("catalog.loadError")}
        </h1>
        <Link to="/products" className="text-brand-700 underline">
          {t("catalog.backToProducts")}
        </Link>
      </div>
    );
  }

  const product = query.data;
  const lang = i18n.language;
  const offers = product.variants.flatMap((v) => v.offers);
  const best = offers[0];
  const off =
    product.best_price_paisa != null
      ? discountPercent(product.best_price_paisa, product.mrp_paisa)
      : null;

  return (
    <article className="space-y-8">
      <nav aria-label={t("catalog.breadcrumb")} className="text-sm text-stone-600">
        <ol className="flex flex-wrap gap-1">
          <li>
            <Link to="/products" className="hover:underline">
              {t("catalog.allProducts")}
            </Link>
          </li>
          {product.parent_category && (
            <li>
              <span aria-hidden="true">/ </span>
              <Link
                to={`/products?category=${product.parent_category.slug}`}
                className="hover:underline"
              >
                {categoryName(product.parent_category, lang)}
              </Link>
            </li>
          )}
          <li>
            <span aria-hidden="true">/ </span>
            <Link to={`/products?category=${product.category.slug}`} className="hover:underline">
              {categoryName(product.category, lang)}
            </Link>
          </li>
        </ol>
      </nav>

      <div className="grid gap-6 md:grid-cols-2">
        <div className="space-y-2">
          <ProductImage
            image={product.images[0]}
            size="full"
            className="aspect-square w-full rounded-lg"
          />
          <ImageCredit image={product.images[0]} />
        </div>

        <div className="space-y-4">
          <div className="space-y-1">
            {product.brand && <p className="text-sm text-stone-500">{product.brand}</p>}
            <h1 className="text-2xl font-bold text-stone-900">{product.name_en}</h1>
            {product.is_local_product && (
              <p className="inline-block rounded bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">
                {t("catalog.madeInNepal")}
              </p>
            )}
          </div>

          {product.best_price_paisa != null ? (
            <div className="space-y-1">
              <p className="flex flex-wrap items-baseline gap-x-3">
                <span className="text-3xl font-bold text-stone-900">
                  {formatNpr(product.best_price_paisa, lang)}
                </span>
                {off != null && product.mrp_paisa != null && (
                  <>
                    <s className="text-stone-500">{formatNpr(product.mrp_paisa, lang)}</s>
                    <span className="font-medium text-brand-700">
                      {t("catalog.percentOff", { percent: off })}
                    </span>
                  </>
                )}
              </p>
              <p className="text-sm text-stone-600">{t("catalog.landedNote")}</p>
              {product.lowest_in_30_days && (
                <p className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-3 py-1 text-sm font-medium text-brand-900">
                  <span aria-hidden="true">↓</span> {t("catalog.lowestIn30Days")}
                </p>
              )}
            </div>
          ) : (
            <p className="text-stone-600">{t("catalog.unavailable")}</p>
          )}

          {best && (
            <p className="text-sm text-stone-700">
              {t("catalog.deliveryDays", {
                min: best.delivery_days_min,
                max: best.delivery_days_max,
              })}
              {best.cod_available && ` · ${t("catalog.cod")}`}
            </p>
          )}

          <div className="rounded-lg border border-stone-200 bg-white p-4">
            <PriceHistoryChart points={product.price_history} />
          </div>
        </div>
      </div>

      <section aria-labelledby="offers-heading" className="space-y-3">
        <h2 id="offers-heading" className="text-lg font-semibold">
          {t("catalog.compareSellers", { count: offers.length })}
        </h2>
        {offers.length === 0 ? (
          <p className="text-stone-600">{t("catalog.noOffers")}</p>
        ) : (
          <ul className="divide-y divide-stone-200 rounded-lg border border-stone-200 bg-white">
            {offers.map((offer, index) => (
              <OfferRow key={offer.id} offer={offer} best={index === 0} />
            ))}
          </ul>
        )}
      </section>
    </article>
  );
}

function OfferRow({ offer, best }: { offer: Offer; best: boolean }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 p-4">
      <div className="space-y-0.5">
        <p className="font-medium">
          {offer.seller_name}
          {offer.seller_verified && (
            <span className="ml-2 rounded bg-brand-50 px-1.5 py-0.5 text-xs font-medium text-brand-700">
              {t("catalog.verifiedSeller")}
            </span>
          )}
        </p>
        <p className="text-xs text-stone-600">
          {formatNpr(offer.price_paisa, lang)} +{" "}
          {offer.delivery_fee_paisa > 0
            ? t("catalog.deliveryFee", { fee: formatNpr(offer.delivery_fee_paisa, lang) })
            : t("catalog.freeDelivery")}
          {" · "}
          {offer.stock > 0 ? t("catalog.inStock", { count: offer.stock }) : t("catalog.outOfStock")}
        </p>
      </div>
      <div className="text-right">
        <p className="font-semibold">{formatNpr(offer.landed_price_paisa, lang)}</p>
        {best && <p className="text-xs font-medium text-brand-700">{t("catalog.bestPrice")}</p>}
      </div>
    </li>
  );
}
