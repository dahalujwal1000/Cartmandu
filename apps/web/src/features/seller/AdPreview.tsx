import { useTranslation } from "react-i18next";

import type { SellerCampaignIn, SellerListing } from "../../api/client";
import { formatNpr } from "../../lib/money";
import { AdChip } from "../ads/AdParts";
import { ProductImage } from "../catalog/ProductImage";

/**
 * A sketch of the ad on the home page, from what is filled in so far: the shop's name, the
 * products and the headline. Not the live slot, so it records no view and no click.
 */
export function AdPreview({
  slot,
  shop,
  products,
  headline,
  sub,
  lang,
}: {
  slot: SellerCampaignIn["slot"];
  shop: string;
  products: SellerListing[];
  headline: string;
  sub: string;
  lang: string;
}) {
  const { t } = useTranslation();
  const first = products[0];

  let body;
  if (!first) {
    body = (
      <div className="flex h-40 items-center justify-center rounded-xl border border-dashed border-stone-300 px-6 text-center text-sm text-stone-500">
        {t("seller.ads.preview.empty")}
      </div>
    );
  } else if (slot === "home_grid_sponsored") {
    body = (
      <div className="mx-auto w-44 overflow-hidden rounded-xl border border-stone-200 bg-white">
        <div className="relative bg-stone-100">
          <ProductImage image={first.image} size="thumb" className="aspect-square w-full" />
          <span className="absolute top-2 left-2">
            <AdChip kind="sponsored" tone="sponsored" />
          </span>
        </div>
        <div className="space-y-0.5 p-2.5">
          <p lang="en" className="line-clamp-2 text-sm leading-snug font-medium text-stone-900">
            {first.name_en}
          </p>
          <p className="money text-[0.9375rem] font-semibold">
            {formatNpr(first.price_paisa, lang)}
          </p>
          <p lang="en" className="truncate text-xs text-stone-600">
            {shop}
          </p>
        </div>
      </div>
    );
  } else if (slot === "home_brand_row") {
    body = (
      <div className="space-y-2 rounded-xl border border-stone-200 bg-white p-2.5">
        <div className="rounded-lg bg-brand-800 p-3 text-white">
          <AdChip kind="sponsoredBrand" tone="sponsored" />
          <p lang="en" className="mt-2 font-display text-base leading-tight font-bold">
            {shop}
          </p>
          <p className="mt-0.5 line-clamp-2 text-xs opacity-90">{headline || " "}</p>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {[0, 1, 2].map((i) => (
            <div key={i} className="aspect-square overflow-hidden rounded-md bg-stone-100">
              {products[i] && (
                <ProductImage image={products[i]!.image} size="thumb" className="h-full w-full" />
              )}
            </div>
          ))}
        </div>
      </div>
    );
  } else {
    body = (
      <div className="flex items-center gap-3 overflow-hidden rounded-xl bg-brand-800 p-4 text-white">
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="flex items-center gap-2">
            <AdChip kind="ad" />
            <span
              lang="en"
              className="truncate text-[0.6875rem] tracking-[0.15em] uppercase opacity-90"
            >
              {shop}
            </span>
          </p>
          <p className="line-clamp-2 font-display text-lg leading-tight font-black">
            {headline || t("seller.ads.preview.headline")}
          </p>
          {sub && <p className="line-clamp-2 text-xs opacity-90">{sub}</p>}
          <span
            lang="en"
            className="inline-flex rounded-full bg-white px-3 py-1 text-xs font-semibold text-stone-900"
          >
            Visit the shop
          </span>
        </div>
        <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-white/95 p-1">
          <ProductImage image={first.image} size="thumb" className="h-full w-full" />
        </div>
      </div>
    );
  }

  return (
    <aside
      aria-label={t("seller.ads.preview.title")}
      className="space-y-2.5 xl:sticky xl:top-24 xl:col-start-2 xl:row-span-2 xl:row-start-2 xl:self-start"
    >
      <p className="text-sm font-medium text-stone-900">{t("seller.ads.preview.title")}</p>
      <div className="rounded-xl bg-stone-50 p-3 ring-1 ring-stone-200/70 ring-inset">{body}</div>
      <p className="text-xs leading-relaxed text-pretty text-stone-500">
        {t("seller.ads.preview.note")}
      </p>
    </aside>
  );
}
