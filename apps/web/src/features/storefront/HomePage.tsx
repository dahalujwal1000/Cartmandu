import { productName } from "../../lib/productName";
import { useQueries } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { ProductSummary, Recommendation } from "../../api/client";
import { AdLeaderboard } from "../ads/AdLeaderboard";
import { AdSkeleton, SplitBanners, SponsoredBrandRow } from "../ads/AdSlots";
import { useHomeAds, type SponsoredProduct } from "../ads/api";
import { useCurrentUser } from "../auth/api";
import { productQuery, useDeals, useProducts } from "../catalog/api";
import { DealCard } from "../catalog/DealCard";
import { CategoryTiles } from "./CategoryTiles";
import { FestivalShelf, SHELF_CARDS, useFestivalShelf } from "./FestivalShelf";
import { HomeHero } from "./HomeHero";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { SaleBanner } from "../sales/SaleBanner";
import { useShopFestival } from "../sales/shopLook";
import { ProductCard, type Sponsorship } from "../catalog/ProductCard";
import { ProductImage } from "../catalog/ProductImage";
import { HOME_GRID, SkeletonCards } from "../catalog/SkeletonCards";
import { Loading } from "../../components/Skeletons";
import { recentlyViewed, useShopperRecommendations } from "../recommendations/api";
import { useReason } from "../recommendations/RecommendationRow";

const PICKED = 8;
const SPONSORED_AT = [0, 5]; // DESIGN.md 4: positions 1 and 6, at most 25% of the grid
/** Asked for beyond what a section shows: some are already on the festival shelf or paid cards. */
const SPARE = SHELF_CARDS + SPONSORED_AT.length;

/**
 * The home page (DESIGN.md, 2026-12 redesign; ADR 0032). The hero features a collection or sale.
 * It never carries an ad. Paid placements sit only in reserved slots below it, each labelled,
 * and an empty slot collapses. Near a festival its shelf comes first (ADR 0038). No product
 * appears twice on the page.
 */
export function HomePage() {
  // Phones get at most two ad placements (the sponsored cards and one banner): the split
  // banners and the sponsored shop row are not rendered there, so they record no impression.
  const roomy = useMediaQuery("(width >= 40rem)", true);
  const recent = useRecentProducts();
  const ads = useHomeAds();
  const sponsored = ads.data?.sponsored ?? [];
  const paid = new Set(sponsored.map((s) => s.product.id));
  const festival = useShopFestival();
  // Both grids wait for the ads (or their failure), so cards never shuffle once shown.
  const shelf = useFestivalShelf(festival, paid, ads.isPending);
  const shelved = new Set(shelf?.items.map((pick) => pick.product.id));
  const picked = usePicked(sponsored, shelved, ads.isPending || !!shelf?.pending);
  const shown = new Set([...shelved, ...picked.cards.map((c) => c.product.id)]);
  if (roomy) for (const p of ads.data?.brand_row?.products ?? []) shown.add(p.id);

  return (
    <div className="pb-16">
      <HomeHero festival={festival} ideas={!!shelf} />
      <div className="mx-auto max-w-[1180px] space-y-4 sm:space-y-9 px-4 sm:px-6">
        <CategoryTiles />
        {shelf && <FestivalShelf shelf={shelf} />}
        <SaleBanner upcomingOnly />
        <ProductSection
          id="picked-heading"
          title={picked.title}
          pending={picked.pending}
          error={picked.error}
          onRetry={picked.retry}
        >
          {picked.cards.map((c) => (
            <ProductCard
              key={c.product.id}
              product={c.product}
              note={c.note}
              sponsored={c.sponsored}
            />
          ))}
        </ProductSection>
        <RealDeals />
        <RecentProducts products={recent} />
        {roomy && !ads.data?.leaderboard.length && <PromoStrip />}
        {ads.isPending ? (
          <AdSkeleton className="h-[263px] sm:h-[250px]" />
        ) : (
          ads.data &&
          ads.data.leaderboard.length > 0 && <AdLeaderboard ads={ads.data.leaderboard} />
        )}
        <NewArrivals exclude={shown} />
        {roomy && ads.data && (
          <SplitBanners paid={ads.data.split_paid} house={ads.data.split_house} />
        )}
        {roomy && ads.data?.brand_row && <SponsoredBrandRow row={ads.data.brand_row} />}
      </div>
    </div>
  );
}

// --- Recently viewed -----------------------------------------------------------------------

function useRecentProducts() {
  const results = useQueries({
    queries: [...new Set(recentlyViewed())]
      .slice(0, 4)
      .map((slug) => ({ ...productQuery(slug), retry: false, staleTime: 60000 })),
  });
  return results.flatMap((r) => (r.data ? [r.data] : []));
}
function RecentProducts({ products }: { products: ReturnType<typeof useRecentProducts> }) {
  const { t, i18n } = useTranslation();
  if (!products.length) return null;
  return (
    <section aria-labelledby="recent-products">
      <h2 className="mb-4 text-2xl font-semibold" id="recent-products">
        {t("shopUI.recent")}
      </h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {products.map((product) => (
          <Link
            key={product.slug}
            to={"/products/" + product.slug}
            className="surface flex min-h-16 items-center gap-3 p-2 text-sm font-medium hover:underline"
          >
            <ProductImage
              image={product.images[0]}
              size="thumb"
              className="size-14 shrink-0 rounded-lg"
            />
            <span className="line-clamp-2">{productName(product, i18n.language)}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}

// --- Product sections --------------------------------------------------------------------------

interface Card {
  product: ProductSummary;
  note?: string;
  sponsored?: Sponsorship;
}

/** "Picked for you" for shoppers with history, otherwise "Popular right now"; the paid cards
 * take positions 1 and 6 only, so organic order is never changed, only shifted. `shelved` are the
 * products already on the festival shelf above. */
function usePicked(sponsored: SponsoredProduct[], shelved: Set<string>, waiting: boolean) {
  const { t } = useTranslation();
  const me = useCurrentUser();
  const shopper = me.isSuccess && (!me.data || me.data.role === "buyer");
  const recs = useShopperRecommendations(shopper, PICKED + SPARE);
  const topRated = useProducts({ sort: "rating" }, PICKED + SPARE);
  const reason = useReason();

  const fromRecs = shopper && !recs.isError;
  const organic: Card[] = fromRecs
    ? (recs.data?.items ?? []).map((item: Recommendation) => ({
        product: item.product,
        note: reason(item),
      }))
    : (topRated.data?.pages[0]?.items ?? []).map((product) => ({ product }));
  const personal =
    fromRecs &&
    (recs.data?.items ?? []).some((i) => i.reason !== "popular" && i.reason !== "new_arrival");

  const paid: Card[] = sponsored.map((s) => ({
    product: s.product,
    sponsored: { brand: s.brand, audience: s.audience, token: s.token },
  }));
  const placed = new Set([...shelved, ...paid.map((c) => c.product.id)]);
  const cards = organic.filter((c) => !placed.has(c.product.id)).slice(0, PICKED - paid.length);
  // A reason worth showing is one that differs from card to card (DESIGN.md 3.5).
  const counts = new Map<string, number>();
  for (const c of cards) if (c.note) counts.set(c.note, (counts.get(c.note) ?? 0) + 1);
  for (const c of cards)
    if (!personal || (c.note && (counts.get(c.note) ?? 0) > 1)) c.note = undefined;
  SPONSORED_AT.forEach((at, i) => {
    const ad = paid[i];
    if (ad) cards.splice(Math.min(at, cards.length), 0, ad);
  });

  const source = fromRecs ? recs : topRated;
  return {
    title: personal ? t("home.picked") : t("home.popular"),
    cards,
    pending: me.isPending || source.isPending || waiting,
    error: source.isError,
    retry: () => void source.refetch(),
  };
}

/** Organic, never an ad slot (N8): shown only when some offer really is below its usual price. */
function RealDeals() {
  const { t } = useTranslation();
  const deals = useDeals(8);
  const items = deals.data?.pages[0]?.items ?? [];
  if (items.length === 0) return null;
  return (
    <ProductSection
      id="deals-heading"
      title={t("deals.title")}
      viewAll="/deals"
      pending={false}
      error={false}
      onRetry={() => void deals.refetch()}
    >
      {items.map((d) => (
        <DealCard key={d.offer_id} deal={d} />
      ))}
    </ProductSection>
  );
}

function NewArrivals({ exclude }: { exclude: Set<string> }) {
  const { t } = useTranslation();
  const compact = useMediaQuery("(width < 40rem)", false);
  const query = useProducts({ sort: "newest" }, 16 + SPARE);
  const items = (query.data?.pages[0]?.items ?? [])
    .filter((p) => !exclude.has(p.id))
    .slice(0, compact ? 4 : 8);
  return (
    <ProductSection
      id="new-heading"
      title={t("catalog.newArrivals")}
      viewAll="/products?sort=newest"
      pending={query.isPending}
      error={query.isError}
      onRetry={() => void query.refetch()}
    >
      {items.map((p) => (
        <ProductCard key={p.id} product={p} />
      ))}
    </ProductSection>
  );
}

function ProductSection({
  id,
  title,
  viewAll = "/products",
  pending,
  error,
  onRetry,
  children,
}: {
  id: string;
  title: string;
  viewAll?: string;
  pending: boolean;
  error: boolean;
  onRetry: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <section aria-labelledby={id} className="space-y-2 sm:space-y-5">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id={id} className="text-xl leading-snug font-bold text-stone-900 min-[23rem]:text-2xl">
          {title}
        </h2>
        <Link
          to={viewAll}
          className="inline-flex min-h-11 shrink-0 items-center text-[0.875rem] font-semibold text-brand-700 hover:underline"
        >
          {t("catalog.viewAll")}
        </Link>
      </div>
      {pending ? (
        <Loading>
          <SkeletonCards grid={HOME_GRID} />
        </Loading>
      ) : error ? (
        <p role="alert" className="surface flex flex-wrap items-center gap-3 p-5 text-stone-700">
          {t("home.loadError")}
          <button type="button" onClick={onRetry} className="btn-secondary">
            {t("home.retry")}
          </button>
        </p>
      ) : (
        <ul className={HOME_GRID}>{children}</ul>
      )}
    </section>
  );
}

/** Slot top_strip: Cartmandu's own promotion, so it says so rather than "Ad". */
function PromoStrip() {
  const { t } = useTranslation();
  const ads = useHomeAds();
  const promo = ads.data?.promo;
  if (!promo) return null;
  return (
    <aside
      aria-label={t("ads.label.house")}
      className="bg-brass-400 px-4 py-2 text-center text-[0.875rem] font-medium text-brand-900 print:hidden"
    >
      <p className="mx-auto flex min-h-5 max-w-[1180px] flex-wrap items-center justify-center gap-x-2">
        <b>{promo.headline}</b>
        <span aria-hidden="true">·</span>
        <span>{promo.sub}</span>
        <Link
          to={promo.href}
          className="font-semibold underline underline-offset-2 hover:no-underline"
        >
          {promo.cta} →
        </Link>
      </p>
    </aside>
  );
}
