import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router-dom";

import type { DeliveryEstimate, Offer, ProductDetail } from "../../api/client";
import { fillRows, useColumns } from "../../hooks/useColumns";
import { discountPercent, formatNpr } from "../../lib/money";
import { moveTo } from "../../lib/moveTo";
import { productName } from "../../lib/productName";
import { useCanBuy } from "../cart/api";
import { useDeliveryDistrict, useDeliveryEstimates } from "../checkout/api";
import { QuestionsSection } from "../questions/QuestionsSection";
import { useProductRecommendations } from "../recommendations/api";
import { RecommendationRow } from "../recommendations/RecommendationRow";
import { Together } from "../recommendations/Together";
import { RatingLine } from "../reviews/RatingLine";
import { ReviewsSection } from "../reviews/ReviewsSection";
import { useSaleBoundary } from "../sales/api";
import { SaveButton } from "../wishlist/SaveButton";
import { AboutItem } from "./AboutItem";
import { categoryName } from "./api";
import { BuyBox } from "./BuyBox";
import { hasChoice, inSize, onePerSeller, type Variant } from "./choice";
import { FitNote } from "./FitNote";
import { cheapestFirst, delivered } from "./offers";
import type { DeliveryWords } from "./OfferParts";
import { OptionPicker } from "./OptionPicker";
import { PriceHistoryChart } from "./PriceHistoryChart";
import { ProductGallery } from "./ProductGallery";
import { SellerOffers } from "./SellerOffers";
import { SellToo } from "./SellToo";
import { ShareButton } from "./ShareButton";
import { SizeGuide } from "./SizeGuide";
import { isGarment, sizeChart } from "./sizeChart";

/** Similar products below, before the last row is filled. */
const SIMILAR = 8;

type Estimates = Map<string, DeliveryEstimate> | undefined;

/** Which offers the page shows and which one the buy box takes, for this size and address. */
function pickOffers(
  variants: Variant[],
  chosen: Variant | undefined,
  linkedId: string | null,
  estimates: Estimates,
) {
  const price = (offer: Offer) => delivered(offer, estimates?.get(offer.id));
  const every = variants.flatMap((variant) => variant.offers);
  const offers = cheapestFirst(chosen ? chosen.offers : onePerSeller(every), price);
  const cheapest = offers.find((offer) => offer.stock > 0);
  // A sale card links to one offer. It stands for its seller: the size is the buyer's to choose.
  const linked = every.find((offer) => offer.id === linkedId);
  const linkedStock = every.some((o) => o.seller_id === linked?.seller_id && o.stock > 0);
  const requested = offers.find((o) => o.seller_id === linked?.seller_id && o.stock > 0);
  const best = requested ?? cheapest;
  return { offers, cheapest, requested, best, linked: linkedStock ? linked : undefined, price };
}

export function ProductView({ product, phone }: { product: ProductDetail; phone: boolean }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [params, setParams] = useSearchParams();
  const [quantity, setQuantity] = useState(1);
  const [asked, setAsked] = useState(false);
  const picker = useRef<HTMLFieldSetElement>(null);
  const { variants } = product;
  const all = variants.flatMap((variant) => variant.offers);
  useSaleBoundary(all.map((offer) => offer.sale?.ends_at));
  const [district, setDistrict] = useDeliveryDistrict();
  const estimates = useDeliveryEstimates(
    district,
    all.map((offer) => offer.id),
  );
  const recommendations = useProductRecommendations(
    product.slug,
    fillRows(SIMILAR, useColumns("reading")),
  );
  const canBuy = useCanBuy();

  const choice = hasChoice(variants);
  const chosen = choice
    ? (variants.find((v) => v.id === params.get("variant")) ?? inSize(variants, params.get("size")))
    : variants[0];
  const chart = sizeChart(product);
  const linkedId = params.get("offer");
  // Sizes make the buying side longer, and a single photo has no row of small ones under it: then
  // the description fills the space below the photo. Otherwise it goes below both, across the page.
  const aboutBeside = choice || product.images.length < 2;
  const { offers, cheapest, requested, best, linked, price } = pickOffers(
    variants,
    chosen,
    linkedId,
    estimates.data,
  );
  const delivery = (offer: Offer): DeliveryWords => ({
    district,
    estimate: estimates.data?.get(offer.id),
    failed: estimates.isError || (estimates.isSuccess && !estimates.isPlaceholderData),
  });
  const quoted = !!district && offers.every((o) => o.stock <= 0 || estimates.data?.has(o.id));
  const total = best ? price(best) : null;
  const low = product.lowest_in_30_days && total === product.best_price_paisa;
  const name = productName(product, lang);
  const model = name.includes(product.name_en) ? null : (
    <p lang="en" className="text-sm text-stone-500 wrap-anywhere">
      {product.name_en}
    </p>
  );

  function handleChoose(variantId: string) {
    setParams(
      (now) => {
        now.set("variant", variantId);
        now.delete("size");
        return now;
      },
      { replace: true },
    );
  }

  function askForChoice() {
    setAsked(true);
    const first = picker.current?.querySelector<HTMLInputElement>("input:enabled");
    moveTo(picker.current, "center");
    first?.focus({ preventScroll: true });
  }
  const onNeedChoice = choice && !chosen ? askForChoice : undefined;

  const actions = (
    <>
      <ShareButton slug={product.slug} name={name} />
      <SaveButton slug={product.slug} name={name} />
    </>
  );
  const priceBlock = best ? (
    <PriceBlock
      total={price(best)}
      from={!chosen && dependsOnChoice(variants, price)}
      offer={best}
      estimate={estimates.data?.get(best.id)}
      mrp={product.mrp_paisa}
      district={district}
      quoted={quoted}
    />
  ) : (
    <p className="text-stone-600">{t("catalog.unavailable")}</p>
  );

  return (
    <article className="md:space-y-8">
      {!phone && <Breadcrumb product={product} />}
      <div
        className={`grid gap-4 md:grid-cols-2 md:gap-x-10 md:gap-y-6 lg:grid-cols-[1.1fr_1fr] ${aboutBeside ? "md:grid-rows-[auto_1fr]" : ""}`}
      >
        <div className="relative min-w-0">
          <ProductGallery images={product.images} phone={phone} />
          {phone && <div className="photo-actions">{actions}</div>}
        </div>
        <div className={`space-y-4 md:space-y-6 ${aboutBeside ? "md:row-span-2" : ""}`}>
          {phone && priceBlock}
          <div className="space-y-2">
            {product.brand && (
              <p className="text-sm text-stone-500 wrap-anywhere">{product.brand}</p>
            )}
            <div className="flex items-start justify-between gap-3">
              <h1 className="text-2xl leading-tight font-semibold text-stone-900 max-md:wrap-anywhere md:text-4xl">
                {name}
              </h1>
              {!phone && (
                <div className="mt-1 ml-auto flex shrink-0 items-center gap-2">{actions}</div>
              )}
            </div>
            {model}
            <RatingLine product={product} />
            <Facts local={product.is_local_product} low={low} />
          </div>
          {!phone && priceBlock}

          {choice && (
            <div className="relative">
              <OptionPicker
                boxRef={picker}
                variants={variants}
                garment={isGarment(product)}
                chosen={chosen}
                onChoose={handleChoose}
                asked={asked}
              />
              {chart && <SizeGuide chart={chart} onChoose={handleChoose} />}
              {product.fit && <FitNote fit={product.fit} />}
            </div>
          )}
          {linkedId && !requested && best && (
            <p role="status" className="text-sm text-madder-700">
              {linked
                ? t("options.sellerWithout", { seller: linked.seller_name })
                : t("sale.noOffer")}
            </p>
          )}
          {!canBuy && <SellToo product={product} />}
          {best && canBuy && (
            <BuyBox
              key={best.id}
              phone={phone}
              selected={!!requested}
              offer={best}
              quantity={quantity}
              onQuantity={setQuantity}
              delivery={delivery(best)}
              onDistrict={setDistrict}
              onNeedChoice={onNeedChoice}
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
        </div>
        {aboutBeside && (
          <AboutItem
            product={product}
            variant={chosen}
            narrow
            credits={phone}
            className="md:col-start-1 md:row-start-2"
          />
        )}
      </div>

      {/* From here every section starts with a line and the same room on both sides of it. */}
      <div className="space-y-8 max-md:pt-5">
        {!aboutBeside && <AboutItem product={product} variant={chosen} credits={phone} />}

        {best && canBuy && (
          <Together
            product={product}
            offer={best}
            estimate={estimates.data?.get(best.id)}
            district={district}
            onNeedChoice={onNeedChoice}
          />
        )}

        <div className="grid gap-10 border-t border-stone-200 pt-8 lg:grid-cols-[1fr_22rem] lg:items-start">
          <SellerOffers
            offers={offers}
            cheapest={cheapest}
            delivery={delivery}
            productSlug={product.slug}
            onNeedChoice={onNeedChoice}
          />
          <div className="surface p-5">
            <PriceHistoryChart points={product.price_history} />
          </div>
        </div>

        <ReviewsSection slug={product.slug} />
        <QuestionsSection
          slug={product.slug}
          sellerIds={[...new Set(all.map((offer) => offer.seller_id))]}
        />

        <RecommendationRow
          id="also-like-heading"
          title={t("recommend.alsoLike")}
          items={recommendations.data?.items ?? []}
          here={product.slug}
          className="border-t border-stone-200 pt-8"
        />
        {phone && (
          <Link to={`/c/${product.category.slug}`} className="btn-secondary w-full">
            {t("categoryPage.everything", { name: categoryName(product.category, lang) })}
          </Link>
        )}
      </div>
    </article>
  );
}

/** Whether another size can cost something else: then the price above the choice is a "from". */
function dependsOnChoice(variants: Variant[], price: (offer: Offer) => number): boolean {
  const best = variants.flatMap((variant) => {
    const prices = variant.offers.filter((offer) => offer.stock > 0).map(price);
    return prices.length > 0 ? [Math.min(...prices)] : [];
  });
  return new Set(best).size > 1;
}

function Breadcrumb({ product }: { product: ProductDetail }) {
  const { t, i18n } = useTranslation();
  const above = [product.parent_category, product.category].filter((c) => c != null);
  return (
    <nav aria-label={t("catalog.breadcrumb")} className="text-sm text-stone-600">
      <ol className="flex flex-wrap gap-1">
        <li>
          <Link to="/products" className="hover:text-brand-800 hover:underline">
            {t("catalog.allProducts")}
          </Link>
        </li>
        {above.map((category) => (
          <li key={category.slug}>
            <span aria-hidden="true" className="text-stone-500">
              /{" "}
            </span>
            <Link
              to={`/products?category=${category.slug}`}
              className="hover:text-brand-800 hover:underline"
            >
              {categoryName(category, i18n.language)}
            </Link>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** One quiet line of facts instead of a pile of badges. */
function Facts({ local, low }: { local: boolean; low: boolean }) {
  const { t } = useTranslation();
  if (!local && !low) return null;
  return (
    <p className="flex flex-wrap gap-x-3 gap-y-1 text-sm font-medium text-stone-700">
      {local && <span>{t("catalog.madeInNepal")}</span>}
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
  );
}

type PriceProps = {
  total: number;
  from: boolean;
  offer: Offer;
  estimate: DeliveryEstimate | undefined;
  mrp: number | null;
  district: string;
  quoted: boolean;
};

function PriceBlock({ total, from, offer, estimate, mrp, district, quoted }: PriceProps) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const off = discountPercent(total, mrp);
  const unknown = district ? "catalog.plusDelivery" : "catalog.estimateBreakdown";
  return (
    <div className="space-y-1.5">
      <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        {from && <span className="text-stone-600">{t("options.from")}</span>}
        <span className="money font-display text-3xl font-semibold text-stone-900 sm:text-4xl">
          {formatNpr(total, lang)}
        </span>
        {off != null && mrp != null && (
          <>
            <span className="text-stone-500">
              {t("catalog.mrp")} <s>{formatNpr(mrp, lang)}</s>
            </span>
            <span className="font-semibold text-madder-700">
              {t("catalog.percentOff", { percent: off })}
            </span>
          </>
        )}
      </p>
      <p className="text-sm text-stone-700">
        {t(estimate ? "catalog.deliveryBreakdown" : unknown, {
          item: formatNpr(offer.sale_price_paisa ?? offer.price_paisa, lang),
          fee: formatNpr(estimate?.fee_paisa ?? offer.delivery_fee_paisa, lang),
          district,
        })}
      </p>
      {district && (
        <p className="text-sm text-stone-600">
          {quoted ? t("shopUI.delivered", { district }) : t("shopUI.pending")}
        </p>
      )}
    </div>
  );
}
