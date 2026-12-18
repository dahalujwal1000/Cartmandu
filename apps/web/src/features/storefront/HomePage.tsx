import { BuyerProtection } from "../../components/BuyerProtection";
import { useQueries } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { ProductSummary, Recommendation } from "../../api/client";
import { AdLeaderboard, AdSkeleton, SplitBanners, SponsoredBrandRow } from "../ads/AdSlots";
import { useHomeAds, type SponsoredProduct } from "../ads/api";
import { useCurrentUser } from "../auth/api";
import { productQuery, categoryName, useCategories, useDeals, useProducts } from "../catalog/api";
import { DealCard } from "../catalog/DealCard";
import { HeroShowcase } from "./HeroShowcase";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { useCurrentSales } from "../sales/api";
import { FestivalMotion } from "../sales/FestivalMotion";
import { themes } from "../sales/FestivalArt";
import { SaleBanner } from "../sales/SaleBanner";
import { ProductCard, type Sponsorship } from "../catalog/ProductCard";
import { ProductImage } from "../catalog/ProductImage";
import { recentlyViewed, useShopperRecommendations } from "../recommendations/api";
import { useReason } from "../recommendations/RecommendationRow";

const PICKED = 8;
const SPONSORED_AT = [0, 5]; // DESIGN.md 4: positions 1 and 6, at most 25% of the grid
const GRID =
  "grid gap-x-6 gap-y-7 [grid-template-columns:repeat(auto-fill,minmax(min(240px,100%),1fr))] max-sm:grid-cols-2 max-sm:gap-x-4";

/**
 * The home page (DESIGN.md, 2026-12 redesign; ADR 0032). The hero tells the trust story and
 * never carries an ad. Paid placements sit only in reserved slots below it, each labelled,
 * and an empty slot collapses. No product appears twice on the page.
 */
export function HomePage() {
  const desktop = useMediaQuery("(width >= 48rem)", false);
  const recent = useRecentProducts();
  const ads = useHomeAds();
  const sponsored = ads.data?.sponsored ?? [];
  // The grid waits for the ads (or their failure), so cards never shuffle once shown.
  const picked = usePicked(sponsored, ads.isPending);
  const shown = new Set(picked.cards.map((c) => c.product.id));
  for (const p of ads.data?.brand_row?.products ?? []) shown.add(p.id);

  return (
    <div className="pb-16">
      <Hero>{desktop && <HeroShowcase recent={recent} />}</Hero>
      <div className="mx-auto max-w-[1180px] space-y-6 sm:space-y-9 px-4 sm:px-6">
        <CategoryTiles />
        <SaleBanner />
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
        <PromoStrip />
        {ads.isPending ? (
          <AdSkeleton className="h-[190px]" />
        ) : (
          ads.data &&
          ads.data.leaderboard.length > 0 && <AdLeaderboard ads={ads.data.leaderboard} />
        )}
        {ads.data && <SplitBanners paid={ads.data.split_paid} house={ads.data.split_house} />}
        {ads.data?.brand_row && <SponsoredBrandRow row={ads.data.brand_row} />}
        <NewArrivals exclude={shown} />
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
  const { t } = useTranslation();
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
            <span className="line-clamp-2">{product.name_en}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
function Hero({ children }: { children: ReactNode }) {
  const theme = useCurrentSales().data?.find((e) => e.status === "running")?.theme;
  const { t } = useTranslation();
  return (
    <section
      aria-labelledby="home-heading"
      style={theme && theme !== "classic" ? { backgroundColor: themes[theme] } : undefined}
      className="relative isolate overflow-clip bg-brand-900 text-white [&_:focus-visible]:outline-brass-300"
    >
      {theme && <FestivalMotion theme={theme} ambient />}
      <div
        className={`mx-auto flex max-w-[1180px] flex-wrap items-center gap-5 px-4 pt-5 pb-12 sm:px-6 md:grid md:grid-cols-[55fr_45fr] md:py-0`}
      >
        <div
          className={`flex min-w-0 flex-[1_1_500px] flex-col items-start gap-4 md:pt-7 md:pb-14 md:gap-3`}
        >
          <h1
            id="home-heading"
            className={`text-[1.6rem] leading-tight font-bold text-balance sm:text-[2.2rem] lg:max-w-[535px] lg:text-[clamp(2.625rem,3.5vw,3rem)] lg:leading-[1.12]`}
          >
            <Trans
              i18nKey="home.hero.title"
              components={{ accent: <span className="text-brass-400" /> }}
            />
          </h1>
          <p className="hidden text-base text-brand-100 lg:block">{t("home.lede")}</p>
          <div className="flex flex-wrap gap-3">
            <Link
              to="/products"
              className="inline-flex min-h-11 items-center rounded-[10px] bg-brass-400 px-3 text-sm sm:text-base sm:px-6 sm:py-3 font-semibold text-brand-900 hover:bg-brass-300"
            >
              {t("home.hero.start")}
            </Link>
            <BuyerProtection className="inline-flex min-h-11 items-center rounded-[10px] border border-[#6a6ba0] px-3 text-sm sm:text-base sm:px-6 sm:py-3 font-semibold text-white hover:bg-white/5">
              {t("home.hero.how")}
            </BuyerProtection>
          </div>
          <ul className="hidden sm:flex flex-wrap gap-x-3 xl:gap-x-5 gap-y-2 text-[0.875rem] text-brand-100">
            {(["price", "compare", "cod"] as const).map((k) => (
              <li key={k} className="inline-flex items-center gap-1.5">
                <Tick className="h-4 w-4 text-brass-400" />
                {t(`home.hero.ticks.${k}`)}
              </li>
            ))}
          </ul>
        </div>
        {children}
      </div>
    </section>
  );
}

// --- Category tiles ----------------------------------------------------------------------------

/** Eight starting points, overlapping the hero (DESIGN.md 3.4). Missing categories are skipped. */
const TILES: { slug: string; tint: string; ink: string }[] = [
  { slug: "electronic-devices", tint: "#e3e4f5", ink: "#2e3192" },
  { slug: "womens-fashion", tint: "#f7e1e6", ink: "#8a1f3d" },
  { slug: "groceries-pets", tint: "#e3efdc", ink: "#2f4a2a" },
  { slug: "home-lifestyle", tint: "#f3e9da", ink: "#7a3e12" },
  { slug: "health-beauty", tint: "#f1e4f3", ink: "#6a2a76" },
  { slug: "sports-outdoor", tint: "#dfeeea", ink: "#0e3b3a" },
  { slug: "books-stationery", tint: "#eeebe4", ink: "#3a3a3a" },
  { slug: "nepali-handicrafts", tint: "#fbe7cf", ink: "#8a4a00" },
];

function CategoryTiles() {
  const { t, i18n } = useTranslation();
  const categories = useCategories();
  const tiles = TILES.flatMap((tile) => {
    const cat = categories.data?.find((c) => c.slug === tile.slug);
    return cat ? [{ ...tile, name: categoryName(cat, i18n.language) }] : [];
  });
  return (
    <nav
      aria-label={t("home.tilesLabel")}
      className="relative -mt-7 rounded-xl bg-white p-2 shadow-[var(--shadow-tile)]"
    >
      {categories.isPending ? (
        <div aria-busy="true" className="h-[104px] animate-pulse rounded-xl bg-stone-100">
          <span className="sr-only">{t("common.loading")}</span>
        </div>
      ) : (
        <ul className="grid grid-cols-4 gap-1 lg:grid-cols-8">
          {tiles.map((tile) => (
            <li key={tile.slug} className="min-w-0">
              <Link
                to={`/c/${tile.slug}`}
                className="flex flex-col items-center gap-1.5 rounded-xl px-0.5 py-2 text-center text-xs wrap-anywhere sm:py-3 sm:text-sm leading-tight font-medium text-stone-900 hover:bg-stone-50"
              >
                <span
                  aria-hidden="true"
                  className="flex size-9 sm:size-11 items-center justify-center rounded-full"
                  style={{ backgroundColor: tile.tint, color: tile.ink }}
                >
                  <TileIcon name={tile.slug} />
                </span>
                {tile.name}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </nav>
  );
}

// --- Product sections --------------------------------------------------------------------------

interface Card {
  product: ProductSummary;
  note?: string;
  sponsored?: Sponsorship;
}

/** "Picked for you" for shoppers with history, otherwise "Popular right now"; the paid cards
 * take positions 1 and 6 only, so organic order is never changed, only shifted. */
function usePicked(sponsored: SponsoredProduct[], adsPending: boolean) {
  const { t } = useTranslation();
  const me = useCurrentUser();
  const shopper = me.isSuccess && (!me.data || me.data.role === "buyer");
  const recs = useShopperRecommendations(shopper, PICKED + 2);
  const topRated = useProducts({ sort: "rating" }, PICKED + 2);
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
  // A reason worth showing is one that differs from card to card (DESIGN.md 3.5).
  const counts = new Map<string, number>();
  for (const c of organic) if (c.note) counts.set(c.note, (counts.get(c.note) ?? 0) + 1);
  for (const c of organic)
    if (!personal || (c.note && (counts.get(c.note) ?? 0) > 1)) c.note = undefined;

  const paid: Card[] = sponsored.map((s) => ({
    product: s.product,
    sponsored: { brand: s.brand, audience: s.audience, token: s.token },
  }));
  const paidIds = new Set(paid.map((c) => c.product.id));
  const cards = organic.filter((c) => !paidIds.has(c.product.id)).slice(0, PICKED - paid.length);
  SPONSORED_AT.forEach((at, i) => {
    const ad = paid[i];
    if (ad) cards.splice(Math.min(at, cards.length), 0, ad);
  });

  const source = fromRecs ? recs : topRated;
  return {
    title: personal ? t("home.picked") : t("home.popular"),
    cards,
    pending: me.isPending || source.isPending || adsPending,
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
  const query = useProducts({ sort: "newest" }, 16);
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
    <section aria-labelledby={id} className="space-y-5">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id={id} className="text-2xl leading-snug font-bold text-stone-900">
          {title}
        </h2>
        <Link
          to={viewAll}
          className="inline-flex min-h-11 items-center text-[0.875rem] font-semibold text-brand-700 hover:underline"
        >
          {t("catalog.viewAll")}
        </Link>
      </div>
      {pending ? (
        <ul className={GRID} aria-busy="true" aria-label={t("common.loading")}>
          {Array.from({ length: 8 }, (_, i) => (
            <li key={i} className="space-y-3">
              <div className="aspect-square animate-pulse rounded-xl bg-stone-200" />
              <div className="h-4 w-4/5 animate-pulse rounded bg-stone-200" />
              <div className="h-4 w-2/5 animate-pulse rounded bg-stone-200" />
            </li>
          ))}
        </ul>
      ) : error ? (
        <p role="alert" className="surface flex flex-wrap items-center gap-3 p-5 text-stone-700">
          {t("home.loadError")}
          <button type="button" onClick={onRetry} className="btn-secondary">
            {t("home.retry")}
          </button>
        </p>
      ) : (
        <ul className={GRID}>{children}</ul>
      )}
    </section>
  );
}

// --- Icons (inline, stroke 2, currentColor) ----------------------------------------------------

function Tick({ className }: { className: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m5 12 5 5 9-10" />
    </svg>
  );
}

const ICONS: Record<string, ReactNode> = {
  "electronic-devices": (
    <>
      <rect x="7" y="2" width="10" height="20" rx="2" />
      <path d="M11 18h2" />
    </>
  ),
  "womens-fashion": <path d="M8 3 4 6l2 4 2-1v12h8V9l2 1 2-4-4-3a4 4 0 0 1-8 0z" />,
  "groceries-pets": (
    <>
      <path d="m5 11 4-7m10 7-4-7" />
      <path d="M2 11h20l-2 9H4z" />
      <path d="M9 15v2m6-2v2" />
    </>
  ),
  "home-lifestyle": (
    <>
      <path d="M4 10h16v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z" />
      <path d="M2 10h20M9 6c0-1 1-2 1-3m4 3c0-1 1-2 1-3" />
    </>
  ),
  "health-beauty": (
    <>
      <path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" />
      <path d="M19 16v4m-2-2h4" />
    </>
  ),
  "sports-outdoor": <path d="m3 20 6-10 4 6 3-4 5 8z" />,
  "books-stationery": (
    <>
      <path d="M4 5a2 2 0 0 1 2-2h12v16H6a2 2 0 0 0-2 2z" />
      <path d="M4 21a2 2 0 0 1 2-2h12v2" />
    </>
  ),
  "nepali-handicrafts": (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="8" cy="10" r="1.2" />
      <circle cx="12" cy="7.5" r="1.2" />
      <circle cx="16" cy="10" r="1.2" />
      <path d="M12 21a3 3 0 0 0 0-6 2 2 0 0 1 0-4" />
    </>
  ),
};

function TileIcon({ name }: { name: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-6 w-6"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ICONS[name]}
    </svg>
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
