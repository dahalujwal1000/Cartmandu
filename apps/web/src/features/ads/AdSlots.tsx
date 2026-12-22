import { productName } from "../../lib/productName";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { ProductSummary } from "../../api/client";
import { formatNpr } from "../../lib/money";
import { ProductImage } from "../catalog/ProductImage";
import { AdChip, WhyThisAd } from "./AdParts";
import { sendAdEvent, useAdImpression, type HomeAds } from "./api";

const arrow = (
  <svg
    viewBox="0 0 24 24"
    className="h-4 w-4"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M5 12h14m0 0-6-6m6 6-6 6" />
  </svg>
);

/** Reserved space while loading, so nothing below jumps when the ad arrives (CLS). */
export function AdSkeleton({ className = "" }: { className?: string }) {
  const { t } = useTranslation();
  return (
    <div aria-busy="true" className={`animate-pulse rounded-2xl bg-stone-200 ${className}`}>
      <span className="sr-only">{t("common.loading")}</span>
    </div>
  );
}

/** Slots home_split_left (paid) and home_split_right (house, "From Cartmandu"). */
export function SplitBanners({
  paid,
  house,
}: {
  paid: HomeAds["split_paid"];
  house: HomeAds["split_house"];
}) {
  const { t } = useTranslation();
  const box = useRef<HTMLDivElement>(null);
  useAdImpression(box, paid?.token);
  if (!paid && !house) return null;
  return (
    <div className="grid gap-6 [grid-template-columns:repeat(auto-fit,minmax(min(320px,100%),1fr))]">
      {paid && (
        <div
          ref={box}
          className="relative flex min-h-[200px] flex-col gap-2 rounded-2xl p-6 sm:p-7"
          style={{ backgroundColor: paid.bg, color: paid.fg }}
        >
          <p className="flex items-center gap-3">
            <AdChip kind="ad" />
            <span className="text-[0.8rem] font-medium tracking-[0.15em] uppercase opacity-90">
              {paid.brand}
            </span>
          </p>
          <p className="font-display text-2xl leading-tight font-black text-balance">
            {paid.headline}
          </p>
          {paid.sub && <p className="text-[0.95rem] opacity-90">{paid.sub}</p>}
          <Link
            to={paid.href}
            onClick={() => sendAdEvent(paid.token, "click")}
            className="mt-auto inline-flex min-h-11 items-center gap-2 self-start font-semibold underline underline-offset-4 hover:no-underline"
          >
            {paid.cta}
            {arrow}
          </Link>
          <WhyThisAd
            brand={paid.brand}
            audience={paid.audience}
            className="absolute top-4 right-5 opacity-90"
          />
        </div>
      )}
      {house && (
        <div className="flex min-h-[200px] flex-col gap-2 rounded-2xl border border-stone-200 bg-white p-6 sm:p-7">
          <p className="text-xs font-semibold tracking-[0.1em] text-brand-700 uppercase">
            {t("ads.label.house")}
          </p>
          <p className="font-display text-2xl leading-tight font-black text-balance text-stone-900">
            {house.headline}
          </p>
          <p className="text-[0.95rem] text-stone-600">{house.sub}</p>
          <Link
            to={house.href}
            className="press mt-auto inline-flex min-h-11 items-center gap-2 self-start rounded-full bg-brand-700 px-5 font-semibold text-white hover:bg-brand-800 active:bg-brand-900"
          >
            {house.cta}
          </Link>
        </div>
      )}
    </div>
  );
}

/** Slot home_brand_row: one shop's panel and three of its products (DESIGN.md 4.4). */
export function SponsoredBrandRow({ row }: { row: NonNullable<HomeAds["brand_row"]> }) {
  const { t, i18n } = useTranslation();
  const box = useRef<HTMLElement>(null);
  const ad = row.creative;
  useAdImpression(box, ad.token);
  const click = () => sendAdEvent(ad.token, "click");
  return (
    <section
      ref={box}
      aria-label={t("ads.brandRowLabel", { brand: ad.brand })}
      className="flex flex-wrap gap-6 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6"
    >
      <div
        className="relative flex flex-[1_1_240px] flex-col items-start gap-2 rounded-xl p-5"
        style={{ backgroundColor: ad.bg, color: ad.fg }}
      >
        <AdChip kind="sponsoredBrand" tone="sponsored" />
        <span
          aria-hidden="true"
          className="mt-2 flex h-14 w-14 items-center justify-center rounded-full bg-white font-display text-2xl font-black text-stone-900"
        >
          {ad.brand.charAt(0)}
        </span>
        <p className="font-display text-[1.375rem] leading-tight font-bold">{ad.brand}</p>
        <p className="text-[0.95rem] opacity-90">{ad.headline}</p>
        <Link
          to={ad.href}
          onClick={click}
          className="mt-auto inline-flex min-h-11 items-center gap-2 font-semibold underline underline-offset-4 hover:no-underline"
        >
          {t("ads.visitStore")}
          {arrow}
        </Link>
        <WhyThisAd brand={ad.brand} audience={ad.audience} className="absolute top-4 right-4" />
      </div>
      <ul className="grid flex-[999_1_560px] gap-4 [grid-template-columns:repeat(auto-fit,minmax(150px,1fr))]">
        {row.products.map((p: ProductSummary) => (
          <li key={p.id} className="group relative flex flex-col">
            <div className="overflow-hidden rounded-xl bg-stone-100">
              <ProductImage image={p.image} size="thumb" className="aspect-[4/3] w-full" />
            </div>
            <p className="mt-2 line-clamp-2 text-[0.95rem] leading-snug font-medium text-stone-900">
              <Link
                to={`/products/${p.slug}`}
                onClick={click}
                className="after:absolute after:inset-0 focus:outline-none"
              >
                {productName(p, i18n.language)}
              </Link>
            </p>
            {p.best_price_paisa != null && (
              <p className="money mt-1 text-[1.05rem] font-semibold">
                {formatNpr(p.best_price_paisa, i18n.language)}
              </p>
            )}
            <p className="text-[0.8125rem] text-stone-600">
              {ad.brand}
              {p.cod_available && ` · ${t("catalog.cod")}`}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
