import { productName } from "../../lib/productName";
import { useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { ProductSummary } from "../../api/client";
import { discountPercent, formatNpr, formatNumber } from "../../lib/money";
import { categoryName } from "./api";
import { AdChip, WhyThisAd } from "../ads/AdParts";
import { sendAdEvent, useAdImpression } from "../ads/api";
import { SaveButton } from "../wishlist/SaveButton";
import { ProductImage } from "./ProductImage";

/** A paid placement (ADR 0032): labelled "Sponsored", with who paid and "Why this ad?". */
export interface Sponsorship {
  brand: string;
  audience: string;
  token: string;
}

/** The photo leads; the card has no box of its own, only the image's rounded frame.
 * `note` is a short line under the details, such as why the product is recommended.
 * Sponsored cards never carry a recommendation note. */
export function ProductCard({
  product,
  note,
  footer,
  sponsored,
  promotion,
  offerId = promotion?.offerId,
  size,
  faded = false,
}: {
  product: ProductSummary;
  note?: string;
  footer?: ReactNode;
  sponsored?: Sponsorship;
  promotion?: {
    offerId: string;
    price: number;
    usual: number;
    badge: ReactNode;
    seller: string;
    preview?: boolean;
    remaining?: string;
  };
  /** The one seller's offer the card speaks of: the product opens on it. */
  offerId?: string;
  /** The size the shopper looked for: the product opens in it. */
  size?: string;
  /** Just taken off this list: it keeps its place, so that nothing moves under the finger. */
  faded?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const name = productName(product, i18n.language);
  const category = categoryName(product.category, i18n.language);
  const price = product.best_price_paisa;
  const off = price != null ? discountPercent(price, product.mrp_paisa) : null;
  const link = new URLSearchParams({ ...(offerId && { offer: offerId }), ...(size && { size }) });
  const box = useRef<HTMLLIElement>(null);
  useAdImpression(box, sponsored?.token);

  return (
    <li
      ref={box}
      data-sponsored={sponsored ? "true" : undefined}
      className="group relative flex min-w-0 flex-col rounded-xl has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-600 has-[:focus-visible]:ring-offset-4 has-[:focus-visible]:ring-offset-stone-50"
    >
      <div
        className={`aspect-square w-full overflow-hidden rounded-xl bg-stone-100 transition-opacity duration-150 ${faded ? "opacity-40" : ""} motion-safe:[&_img]:transition-transform motion-safe:[&_img]:duration-300 motion-safe:group-hover:[&_img]:scale-[1.03]`}
      >
        <ProductImage image={product.image} size="thumb" className="size-full" />
      </div>
      {/* Above the card link's overlay, so it gets its own clicks. */}
      {sponsored && (
        <span className="absolute top-2 left-2 z-10">
          <AdChip kind="sponsored" tone="sponsored" />
        </span>
      )}
      <SaveButton slug={product.slug} name={name} onPhoto />
      <div className="flex flex-1 flex-col pt-2 sm:pt-3">
        {!promotion && (
          <p className="hidden sm:block text-[0.8125rem] text-stone-600">{category}</p>
        )}
        <h3 className="mt-0.5 wrap-anywhere min-h-[2.65rem] text-[0.95rem] leading-snug font-semibold text-stone-900">
          {/* The whole card is clickable through this link's ::after overlay. */}
          <Link
            to={{ pathname: `/products/${product.slug}`, search: link.toString() }}
            onClick={sponsored ? () => sendAdEvent(sponsored.token, "click") : undefined}
            className="after:absolute after:inset-0 focus:outline-none"
          >
            <span className="line-clamp-2">
              {product.name_ne === category ? product.name_en : name}
            </span>
          </Link>
        </h3>
        {product.rating_average != null && (product.rating_count ?? 0) > 0 && (
          <p className="mt-1 flex items-center gap-1 text-[0.8rem] text-stone-600 max-sm:order-1">
            <span className="sr-only">
              {t("catalog.ratingLabel", {
                average: formatNumber(product.rating_average, i18n.language),
                count: product.rating_count,
              })}
            </span>
            <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 text-brass-700" aria-hidden="true">
              <path
                fill="currentColor"
                d="M10 1.8l2.5 5.2 5.7.8-4.1 4 1 5.6L10 14.7l-5.1 2.7 1-5.6-4.1-4 5.7-.8z"
              />
            </svg>
            <span aria-hidden="true">
              {formatNumber(product.rating_average, i18n.language)} (
              {formatNumber(product.rating_count ?? 0, i18n.language)})
            </span>
          </p>
        )}
        <div className="pt-1 sm:mt-auto sm:pt-2">
          {promotion ? (
            <>
              {promotion.preview && (
                <p className="text-xs font-semibold text-brand-800">{t("sale.previewPrice")}</p>
              )}
              <p className="flex flex-wrap items-baseline gap-x-1.5 gap-y-1 sm:gap-x-2">
                <strong className="money text-[1.0625rem] sm:text-lg">
                  {formatNpr(promotion.price, i18n.language)}
                </strong>
                <s className="money text-sm text-stone-600">
                  {formatNpr(promotion.usual, i18n.language)}
                </s>
                {/* Madder means discount (DESIGN.md), and it sits with the price it explains. */}
                <span className="rounded bg-madder-50 px-1.5 py-0.5 text-[0.8125rem] font-semibold text-madder-700">
                  {promotion.badge}
                </span>
              </p>
              <p className="truncate text-sm text-stone-700" title={promotion.seller}>
                {promotion.seller}
              </p>
              {promotion.remaining && (
                <p className="mt-1 text-xs font-semibold text-madder-700">{promotion.remaining}</p>
              )}
            </>
          ) : (
            <>
              {price != null ? (
                <p className="flex flex-wrap items-baseline gap-x-1.5 gap-y-1 sm:gap-x-2">
                  <span className="money max-sm:w-full text-[1.0625rem] font-semibold text-stone-900">
                    {formatNpr(price, i18n.language)}
                  </span>
                  {off != null && product.mrp_paisa != null && (
                    <>
                      <span className="text-[0.8125rem] text-stone-600">
                        {t("catalog.mrp")} <s>{formatNpr(product.mrp_paisa, i18n.language)}</s>
                      </span>
                      <span className="rounded bg-madder-50 px-1.5 py-0.5 text-[0.8125rem] font-semibold text-madder-700">
                        {t("catalog.percentOff", { percent: off })}
                      </span>
                    </>
                  )}
                </p>
              ) : (
                <p className="text-sm text-stone-500">{t("catalog.unavailable")}</p>
              )}
              <p className="mt-1 text-[0.8125rem] font-medium text-stone-700">
                {product.in_stock
                  ? t("catalog.sellers", { count: product.offer_count })
                  : t("catalog.outOfStock")}
                {product.cod_available && product.in_stock && ` · ${t("catalog.cod")}`}
              </p>
            </>
          )}
          {note && !sponsored && (
            <p className="mt-1 max-sm:line-clamp-2 text-[0.8125rem] font-medium text-brand-700">
              {note}
            </p>
          )}
          {sponsored && (
            <p className="mt-1 text-xs text-stone-600">
              <span className="max-sm:sr-only">
                {t("ads.promotedBy", { brand: sponsored.brand })}
              </span>
              <span aria-hidden="true" className="sm:hidden">
                {sponsored.brand}
              </span>{" "}
              · <WhyThisAd brand={sponsored.brand} audience={sponsored.audience} />
            </p>
          )}
        </div>
        {footer && (
          <div className="relative z-10 mt-2 flex flex-col gap-2 max-sm:order-2">{footer}</div>
        )}
      </div>
    </li>
  );
}
