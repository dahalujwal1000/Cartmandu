import { productName } from "../../lib/productName";
import { BuyerProtection } from "../../components/BuyerProtection";
import { Fragment, useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";

import { SaveButton } from "../wishlist/SaveButton";
import { ChatButton } from "../chat/ChatButton";
import { ApiError, type DeliveryEstimate, type Offer, type ProductDetail } from "../../api/client";
import { discountPercent, formatNpr, formatNumber } from "../../lib/money";
import { useAddToCart, useCart } from "../cart/api";
import { cartErrorKey } from "../cart/errors";
import { useDeliveryDistrict, useDeliveryEstimates } from "../checkout/api";
import { DistrictSelect } from "../checkout/DistrictSelect";
import { rememberViewed, useProductRecommendations } from "../recommendations/api";
import { RecommendationRow } from "../recommendations/RecommendationRow";
import { RatingLine } from "../reviews/RatingLine";
import { QuestionsSection } from "../questions/QuestionsSection";
import { ReviewsSection } from "../reviews/ReviewsSection";
import { categoryName, useProduct } from "./api";
import { saleName, useSaleBoundary } from "../sales/api";
import { PriceHistoryChart } from "./PriceHistoryChart";
import { ImageCredit, ProductImage } from "./ProductImage";
import { usePageTitle } from "../../hooks/usePageTitle";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { ShareButton } from "./ShareButton";

/** Seller analytics (N16): one daily count per opening, nothing about the shopper.
 * Fire-and-forget: a lost count must never break the page. */
function countView(slug: string) {
  const url = new URL(
    `/api/v1/products/${encodeURIComponent(slug)}/viewed`,
    window.location.origin,
  );
  void fetch(new Request(url, { method: "POST", credentials: "same-origin" })).catch(
    () => undefined,
  );
}

function delivered(offer: Offer, estimate?: DeliveryEstimate) {
  return (
    (offer.sale_price_paisa ?? offer.price_paisa) +
    (estimate?.fee_paisa ?? offer.delivery_fee_paisa)
  );
}

export function ProductPage() {
  const phone = useMediaQuery("(width < 48rem)", false);
  const { slug = "" } = useParams();
  const { t, i18n } = useTranslation();
  const query = useProduct(slug);
  usePageTitle(query.data ? productName(query.data, i18n.language) : undefined);
  const [params, setParams] = useSearchParams();
  const offerId = params.get("offer");
  const variantId = params.get("variant");
  useSaleBoundary(query.data?.variants.flatMap((v) => v.offers.map((o) => o.sale?.ends_at)) ?? []);
  const [district, setDistrict] = useDeliveryDistrict();
  const offerIds = query.data?.variants.flatMap((v) => v.offers.map((o) => o.id)) ?? [];
  const estimates = useDeliveryEstimates(district, offerIds);
  const recommendations = useProductRecommendations(slug);
  const found = query.isSuccess;
  useEffect(() => {
    if (!found) return;
    rememberViewed(slug);
    countView(slug);
  }, [found, slug]);

  if (query.isPending) {
    return (
      <div aria-busy="true" className="grid gap-6 md:grid-cols-2">
        <div className="aspect-square animate-pulse rounded-2xl bg-stone-200" />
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
  const selected =
    product.variants.find((v) => v.offers.some((o) => o.id === offerId)) ??
    product.variants.find((v) => v.id === variantId) ??
    product.variants.find((v) => v.offers.some((o) => o.stock > 0)) ??
    product.variants[0];
  const offers = [...(selected?.offers ?? [])];
  const quoted = !!district && offers.every((o) => o.stock <= 0 || estimates.data?.has(o.id));
  const price = (o: Offer) => delivered(o, estimates.data?.get(o.id));
  offers.sort((a, b) => Number(b.stock > 0) - Number(a.stock > 0) || price(a) - price(b));
  const cheapest = offers.find((o) => o.stock > 0);
  const requested = offers.find((o) => o.id === offerId && o.stock > 0);
  const best = requested ?? cheapest;
  const total = best ? price(best) : null;
  const bestEstimate = best ? estimates.data?.get(best.id) : undefined;
  const off = total != null ? discountPercent(total, product.mrp_paisa) : null;
  const low = product.lowest_in_30_days && total === product.best_price_paisa;
  return (
    <article className="space-y-3 md:space-y-8 max-sm:pb-24">
      <nav aria-label={t("catalog.breadcrumb")} className="text-sm text-stone-600">
        <ol className="flex flex-wrap gap-1">
          <li>
            <Link to="/products" className="hover:text-brand-800 hover:underline">
              {t("catalog.allProducts")}
            </Link>
          </li>
          {product.parent_category && (
            <li>
              <span aria-hidden="true" className="text-stone-500">
                /{" "}
              </span>
              <Link
                to={`/products?category=${product.parent_category.slug}`}
                className="hover:text-brand-800 hover:underline"
              >
                {categoryName(product.parent_category, lang)}
              </Link>
            </li>
          )}
          <li>
            <span aria-hidden="true" className="text-stone-500">
              /{" "}
            </span>
            <Link
              to={`/products?category=${product.category.slug}`}
              className="hover:text-brand-800 hover:underline"
            >
              {categoryName(product.category, lang)}
            </Link>
          </li>
        </ol>
      </nav>

      {phone && (
        <h1 className="text-2xl font-semibold leading-tight wrap-anywhere">
          {productName(product, i18n.language)}
        </h1>
      )}
      <div className="grid gap-4 md:grid-cols-2 md:gap-10 lg:grid-cols-[1.1fr_1fr]">
        <Gallery key={product.id} product={product} />
        <div className="space-y-4 md:space-y-6">
          <div className="space-y-2">
            {!phone && product.brand && <p className="text-sm text-stone-500">{product.brand}</p>}
            <div className="flex items-center justify-between gap-3 md:items-start">
              {phone && product.brand && (
                <p className="text-sm text-stone-500 wrap-anywhere">{product.brand}</p>
              )}
              {!phone && (
                <h1 className="text-[1.85rem] leading-tight font-semibold text-stone-900 sm:text-[2.4rem]">
                  {productName(product, i18n.language)}
                </h1>
              )}
              <div className="ml-auto flex shrink-0 items-center gap-2 md:mt-1">
                <ShareButton slug={product.slug} name={productName(product, i18n.language)} />
                <SaveButton slug={product.slug} name={productName(product, i18n.language)} />
              </div>
            </div>
            <RatingLine slug={product.slug} />
            {(product.is_local_product || low) && (
              // One quiet line of facts instead of a pile of badges.
              <p className="flex flex-wrap gap-x-3 gap-y-1 text-sm font-medium text-stone-700">
                {product.is_local_product && <span>{t("catalog.madeInNepal")}</span>}
                {low && (
                  <span className="inline-flex items-center gap-1 text-juniper-700">
                    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" aria-hidden="true">
                      <path
                        d="M8 3v10m0 0 4-4m-4 4L4 9"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                    {t("catalog.lowestIn30Days")}
                  </span>
                )}
              </p>
            )}
          </div>

          {product.variants.length > 1 && (
            <label className="block text-sm font-medium">
              {t("shopUI.option")}
              <select
                className="field mt-1 w-full"
                value={selected?.id}
                onChange={(event) => setParams({ variant: event.target.value }, { replace: true })}
              >
                {product.variants.map((v) => (
                  <option key={v.id} value={v.id}>
                    {Object.entries(v.attributes)
                      .map(([k, val]) => k + " · " + val)
                      .join(", ") || v.sku}
                  </option>
                ))}
              </select>
            </label>
          )}
          {total != null ? (
            <div className="space-y-1.5">
              <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="money font-display text-3xl font-semibold text-stone-900 sm:text-[2.6rem]">
                  {formatNpr(total, lang)}
                </span>
                {off != null && product.mrp_paisa != null && (
                  <>
                    <span className="text-stone-500">
                      {t("catalog.mrp")} <s>{formatNpr(product.mrp_paisa, lang)}</s>
                    </span>
                    <span className="font-semibold text-madder-700">
                      {t("catalog.percentOff", { percent: off })}
                    </span>
                  </>
                )}
              </p>
              {best && (
                <p className="text-sm text-stone-700">
                  {t(bestEstimate ? "catalog.deliveryBreakdown" : "catalog.estimateBreakdown", {
                    item: formatNpr(best.sale_price_paisa ?? best.price_paisa, lang),
                    fee: formatNpr(bestEstimate?.fee_paisa ?? best.delivery_fee_paisa, lang),
                  })}
                </p>
              )}
              {district && (
                <p className="text-sm text-stone-600">
                  {quoted ? t("shopUI.delivered", { district }) : t("shopUI.pending")}
                </p>
              )}
            </div>
          ) : (
            <p className="text-stone-600">{t("catalog.unavailable")}</p>
          )}

          {offerId && !requested && (
            <p role="status" className="text-sm text-madder-700">
              {t("sale.noOffer")}
            </p>
          )}
          {best && (
            <BuyBox
              key={best.id}
              selected={!!requested}
              offer={best}
              district={district}
              onDistrict={setDistrict}
              estimate={bestEstimate}
            />
          )}

          {offers.length > 1 && (
            <a
              href="#offers-heading"
              className="inline-flex min-h-11 items-center rounded-lg border border-brand-100 bg-brand-50 px-4 text-sm font-semibold text-brand-800 hover:underline"
            >
              {t("catalog.compareSellers", { count: offers.length })} ↓
            </a>
          )}
          <AboutItem product={product} variant={selected} />
        </div>
      </div>

      <div className="grid gap-10 lg:grid-cols-[1fr_22rem] lg:items-start">
        <section aria-labelledby="offers-heading" className="space-y-3">
          <h2 id="offers-heading" className="scroll-mt-36 text-2xl font-semibold">
            {t("catalog.compareSellers", { count: offers.length })}
          </h2>
          {offers.length === 0 ? (
            <p className="text-stone-600">{t("catalog.noOffers")}</p>
          ) : (
            <>
              <ul className="surface divide-y divide-stone-200">
                {offers.map((offer) => (
                  <OfferRow
                    key={offer.id}
                    offer={offer}
                    best={offer === cheapest}
                    estimate={estimates.data?.get(offer.id)}
                    productSlug={product.slug}
                  />
                ))}
              </ul>
              {offers.some((o) => o.seller_verified) && (
                <p className="text-xs text-pretty text-stone-600">{t("catalog.verifiedNote")}</p>
              )}
            </>
          )}
        </section>

        <div className="surface p-5">
          <PriceHistoryChart points={product.price_history} />
        </div>
      </div>

      <ReviewsSection slug={product.slug} />
      <QuestionsSection
        slug={product.slug}
        sellerIds={[...new Set(product.variants.flatMap((v) => v.offers.map((o) => o.seller_id)))]}
      />

      <RecommendationRow
        id="also-like-heading"
        title={t("recommend.alsoLike")}
        items={recommendations.data?.items ?? []}
        here={product.slug}
      />
    </article>
  );
}

function Gallery({ product }: { product: ProductDetail }) {
  const [index, setIndex] = useState(0);
  const { t } = useTranslation();
  const image = product.images[index] ?? product.images[0];
  return (
    <div className="min-w-0 space-y-2 md:sticky md:top-24 md:self-start">
      <ProductImage
        image={image}
        size="full"
        className="aspect-square w-full rounded-2xl max-md:max-h-[clamp(10rem,calc(60svh-13rem),34svh)] md:max-h-[32rem]"
      />
      <ImageCredit image={image} />
      {product.images.length > 1 && (
        <div className="flex gap-2 overflow-x-auto py-1">
          {product.images.map((item, i) => (
            <button
              type="button"
              key={item.url}
              aria-pressed={index === i}
              aria-label={t("shopUI.photo", { n: i + 1 })}
              onClick={() => setIndex(i)}
              className="shrink-0 overflow-hidden rounded-lg border-2 border-transparent aria-pressed:border-brand-700"
            >
              <ProductImage image={item} size="thumb" className="size-16" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
/**
 * "About this item": colour, material and SKU, then the feature bullets (one per line of the
 * description). They come from the source listing in English, so they are marked lang="en".
 */
function AboutItem({
  product,
  variant,
}: {
  product: ProductDetail;
  variant?: ProductDetail["variants"][number];
}) {
  const { t } = useTranslation();
  const bullets = (product.description ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const facts = [
    { label: t("catalog.colour"), value: product.colour },
    { label: t("catalog.material"), value: product.material },
    ...Object.entries(variant?.attributes ?? {}).map(([label, value]) => ({ label, value })),
    // Sellers quote the SKU to start selling a product the catalogue already has (CSV import).
    { label: t("catalog.sku"), value: variant?.sku },
  ].filter((fact): fact is { label: string; value: string } => Boolean(fact.value));

  if (bullets.length === 0 && facts.length === 0) return null;

  return (
    <section aria-labelledby="about-heading" className="space-y-3 border-t border-stone-200 pt-6">
      <h2 id="about-heading" className="text-lg font-semibold text-stone-900">
        {t("catalog.aboutItem")}
      </h2>
      {facts.length > 0 && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-1 text-sm">
          {facts.map((fact) => (
            <Fragment key={fact.label + fact.value}>
              <dt className="text-stone-500">{fact.label}</dt>
              <dd lang="en" className="text-stone-800">
                {fact.value}
              </dd>
            </Fragment>
          ))}
        </dl>
      )}
      {bullets.length > 0 && (
        <ul
          lang="en"
          className="list-disc space-y-1.5 pl-5 text-[0.95rem] leading-relaxed text-pretty text-stone-700 marker:text-stone-500"
        >
          {bullets.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * The best offer, right under the price. On phones its button rides in a bar fixed to the
 * bottom of the screen, where a thumb reaches it; wider screens keep it in place.
 */
function BuyBox({
  selected,
  offer,
  district,
  onDistrict,
  estimate,
}: {
  selected: boolean;
  offer: Offer;
  district: string;
  onDistrict: (district: string) => void;
  estimate: DeliveryEstimate | undefined;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const add = useAddToCart();
  const cart = useCart();
  const navigate = useNavigate();
  const [added, setAdded] = useState(false);
  const inStock = offer.stock > 0;
  const total = delivered(offer, estimate);

  return (
    // gap, not space-y: the live message below collapses when empty and must leave no margin.
    <div className="surface flex flex-col gap-4 p-4 sm:p-5">
      <p className="text-sm text-stone-700">
        {t(selected ? "sale.selected" : "catalog.bestOfferFrom")}{" "}
        <ShopLink offer={offer} className="font-semibold text-stone-900" />
        {offer.seller_verified && (
          <span className="text-stone-500"> · {t("catalog.verifiedSeller")}</span>
        )}
      </p>
      {offer.sale && offer.sale_price_paisa != null && (
        <p className="rounded-lg bg-brass-50 px-3 py-2 text-sm text-stone-800">
          <Link to={`/sale/${offer.sale.slug}`} className="font-semibold text-brand-800 underline">
            {saleName(offer.sale, lang)}
          </Link>{" "}
          {t("sale.offerNote", {
            price: formatNpr(offer.sale_price_paisa, lang),
            usual: formatNpr(offer.price_paisa, lang),
            count: offer.sale.units_left,
            n: formatNumber(offer.sale.units_left, lang),
          })}
        </p>
      )}
      <DeliverTo district={district} onChange={onDistrict} estimate={estimate} offer={offer} />
      <div className="flex items-center gap-3 max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:z-30 max-sm:bg-white max-sm:px-4 max-sm:pt-3 max-sm:pb-[calc(0.75rem+env(safe-area-inset-bottom))] max-sm:shadow-[0_-8px_24px_-12px_rgb(20_20_51/0.25)]">
        <p className="min-w-0 flex-1 sm:hidden">
          <span className="money block font-display text-xl font-semibold text-stone-900">
            {formatNpr(total, lang)}
          </span>
          <span className="block text-xs text-stone-600">
            {estimate ? t("shopUI.delivered", { district }) : t("shopUI.estimated")}
          </span>
        </p>
        {added && !add.isError ? (
          <Link to="/cart" className="btn-secondary max-sm:shrink-0 sm:w-full">
            {t("cart.view")}
          </Link>
        ) : (
          <button
            type="button"
            disabled={!inStock || add.isPending}
            onClick={() => add.mutate({ offerId: offer.id }, { onSuccess: () => setAdded(true) })}
            className="btn-primary max-sm:shrink-0 max-sm:px-6 sm:w-full"
          >
            {inStock ? (add.isPending ? t("cart.adding") : t("cart.add")) : t("catalog.outOfStock")}
          </button>
        )}
      </div>
      {inStock && cart.data?.item_count === 0 && !added && (
        <button
          type="button"
          disabled={add.isPending}
          className="btn-secondary w-full"
          onClick={() =>
            add.mutate(
              { offerId: offer.id },
              {
                onSuccess: (updated) => {
                  setAdded(true);
                  navigate(
                    updated.item_count === 1 && updated.can_checkout ? "/checkout" : "/cart",
                  );
                },
              },
            )
          }
        >
          {t("shopUI.buyNow")}
        </button>
      )}
      <p aria-live="polite" className="text-sm empty:hidden">
        {added && !add.isError && <span className="text-juniper-700">{t("cart.added")}</span>}
        {add.isError && <span className="text-red-700">{t(cartErrorKey(add.error))}</span>}
      </p>
      <BuyerProtection />
    </div>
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
    <div className="space-y-1.5 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={id} className="font-medium text-stone-800">
          {t("delivery.deliverTo")}
        </label>
        <DistrictSelect
          id={id}
          value={district}
          onChange={(e) => onChange(e.target.value)}
          placeholder={t("delivery.chooseDistrict")}
          className="field min-w-0 flex-1 text-[0.95rem]"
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
  productSlug,
}: {
  offer: Offer;
  best: boolean;
  estimate: DeliveryEstimate | undefined;
  productSlug: string;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const add = useAddToCart();
  const [added, setAdded] = useState(false);
  const inStock = offer.stock > 0;
  const unit = offer.sale_price_paisa ?? offer.price_paisa; // a running festival sale (N9)

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 p-4 sm:px-5">
      <div className="space-y-0.5">
        <p className="font-medium">
          <ShopLink offer={offer} />
          {offer.seller_verified && (
            <span className="ml-2 text-xs font-medium text-stone-500">
              {t("catalog.verifiedSeller")}
            </span>
          )}
        </p>
        <p className="text-xs text-stone-600">
          {formatNpr(unit, lang)}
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
          <p className="money font-semibold">{formatNpr(delivered(offer, estimate), lang)}</p>
          {best && (
            <p className="text-xs font-semibold text-juniper-700">{t("catalog.bestPrice")}</p>
          )}
        </div>
        <button
          type="button"
          disabled={!inStock || add.isPending}
          onClick={() => add.mutate({ offerId: offer.id }, { onSuccess: () => setAdded(true) })}
          className="btn-secondary"
        >
          {add.isPending ? t("cart.adding") : t("cart.add")}
        </button>
        <ChatButton
          body={{ seller_id: offer.seller_id, product_slug: productSlug }}
          seller={offer.seller_name}
          className="min-h-11 px-1 text-sm font-medium text-brand-700 underline underline-offset-4"
        />
      </div>
      <p aria-live="polite" className="w-full text-sm empty:hidden">
        {added && !add.isError && (
          <span className="text-juniper-700">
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

/** The seller's name, linking to their shop page when it has one (M5). */
function ShopLink({ offer, className = "" }: { offer: Offer; className?: string }) {
  if (!offer.seller_slug) return <span className={className}>{offer.seller_name}</span>;
  return (
    <Link
      to={`/shops/${offer.seller_slug}`}
      className={`${className} underline decoration-stone-300 underline-offset-4 hover:text-brand-800 hover:decoration-brand-600`}
    >
      {offer.seller_name}
    </Link>
  );
}
