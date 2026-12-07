import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";

import { ApiError, type DeliveryEstimate, type Offer } from "../../api/client";
import { discountPercent, formatNpr } from "../../lib/money";
import { useAddToCart } from "../cart/api";
import { cartErrorKey } from "../cart/errors";
import { useDeliveryDistrict, useDeliveryEstimates } from "../checkout/api";
import { DistrictSelect } from "../checkout/DistrictSelect";
import { categoryName, useProduct } from "./api";
import { PriceHistoryChart } from "./PriceHistoryChart";
import { ImageCredit, ProductImage } from "./ProductImage";

export function ProductPage() {
  const { slug = "" } = useParams();
  const { t, i18n } = useTranslation();
  const query = useProduct(slug);
  const [district, setDistrict] = useDeliveryDistrict();
  const offerIds = query.data?.variants.flatMap((v) => v.offers.map((o) => o.id)) ?? [];
  const estimates = useDeliveryEstimates(district, offerIds);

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
            <DeliverTo
              district={district}
              onChange={setDistrict}
              estimate={estimates.data?.get(best.id)}
              offer={best}
            />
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
              <OfferRow
                key={offer.id}
                offer={offer}
                best={index === 0}
                estimate={estimates.data?.get(offer.id)}
              />
            ))}
          </ul>
        )}
      </section>
    </article>
  );
}

function DeliverTo({
  district,
  onChange,
  estimate,
  offer,
}: {
  district: string;
  onChange: (district: string) => void;
  estimate: DeliveryEstimate | undefined;
  offer: Offer;
}) {
  const { t } = useTranslation();
  const id = useId();

  return (
    <div className="space-y-1.5 rounded-lg border border-stone-200 bg-white p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={id} className="font-medium text-stone-800">
          {t("delivery.deliverTo")}
        </label>
        <DistrictSelect
          id={id}
          value={district}
          onChange={(e) => onChange(e.target.value)}
          placeholder={t("delivery.chooseDistrict")}
          className="min-w-0 flex-1 rounded-md border border-stone-300 bg-white px-2 py-1"
        />
      </div>
      <p className="text-stone-700" aria-live="polite">
        {estimate ? (
          <EstimateText estimate={estimate} />
        ) : (
          <>
            {t("catalog.deliveryDays", {
              min: offer.delivery_days_min,
              max: offer.delivery_days_max,
            })}
            {offer.cod_available && ` · ${t("catalog.cod")}`}
          </>
        )}
      </p>
    </div>
  );
}

function EstimateText({ estimate }: { estimate: DeliveryEstimate }) {
  const { t, i18n } = useTranslation();
  return (
    <>
      {t("catalog.deliveryDays", { min: estimate.days_min, max: estimate.days_max })}
      {" · "}
      {estimate.fee_paisa > 0
        ? t("catalog.deliveryFee", { fee: formatNpr(estimate.fee_paisa, i18n.language) })
        : t("catalog.freeDelivery")}
      {" · "}
      {estimate.cod_available ? t("catalog.cod") : t("delivery.noCod")}
    </>
  );
}

function OfferRow({
  offer,
  best,
  estimate,
}: {
  offer: Offer;
  best: boolean;
  estimate: DeliveryEstimate | undefined;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const add = useAddToCart();
  const [added, setAdded] = useState(false);
  const inStock = offer.stock > 0;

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
          {formatNpr(offer.price_paisa, lang)}
          {!estimate && (
            <>
              {" + "}
              {offer.delivery_fee_paisa > 0
                ? t("catalog.deliveryFee", { fee: formatNpr(offer.delivery_fee_paisa, lang) })
                : t("catalog.freeDelivery")}
            </>
          )}
          {" · "}
          {inStock ? t("catalog.inStock", { count: offer.stock }) : t("catalog.outOfStock")}
        </p>
        {estimate && (
          <p className="text-xs text-stone-600">
            <EstimateText estimate={estimate} />
          </p>
        )}
      </div>
      <div className="flex items-center gap-4">
        <div className="text-right">
          {/* With a district chosen, the total uses that area's delivery fee. */}
          <p className="font-semibold">
            {formatNpr(
              estimate ? offer.price_paisa + estimate.fee_paisa : offer.landed_price_paisa,
              lang,
            )}
          </p>
          {best && <p className="text-xs font-medium text-brand-700">{t("catalog.bestPrice")}</p>}
        </div>
        <button
          type="button"
          disabled={!inStock || add.isPending}
          onClick={() => add.mutate({ offerId: offer.id }, { onSuccess: () => setAdded(true) })}
          className="rounded-md bg-brand-700 px-3 py-2 text-sm font-medium text-white hover:bg-brand-900 disabled:cursor-not-allowed disabled:bg-stone-300 disabled:text-stone-600"
        >
          {add.isPending ? t("cart.adding") : t("cart.add")}
        </button>
      </div>
      <p aria-live="polite" className="w-full text-sm empty:hidden">
        {added && !add.isError && (
          <span className="text-brand-800">
            {t("cart.added")}{" "}
            <Link to="/cart" className="font-medium underline">
              {t("cart.view")}
            </Link>
          </span>
        )}
        {add.isError && <span className="text-red-700">{t(cartErrorKey(add.error))}</span>}
      </p>
    </li>
  );
}
