import { productName } from "../../lib/productName";
import { useQueries } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { DealItem, ProductSummary, Recommendation } from "../../api/client";
import { AdLeaderboard } from "../ads/AdLeaderboard";
import { AdSkeleton, SplitBanners, SponsoredBrandRow } from "../ads/AdSlots";
import { useHomeAds, type SponsoredProduct } from "../ads/api";
import { useCurrentUser } from "../auth/api";
import { productQuery, useDeals, useProducts } from "../catalog/api";
import { CardGrid, type CardRows } from "../catalog/CardGrid";
import { DealCard } from "../catalog/DealCard";
import { CategoryTiles } from "./CategoryTiles";
import { ShopFor } from "./ShopFor";
import { CraftStory, useCraftStory } from "./CraftStory";
import { FestivalShelf, SHELF_CARDS, SPARE_CARDS, useFestivalShelf } from "./FestivalShelf";
import { HOME_DEALS, HomeHero } from "./HomeHero";
import { fillRows, useColumns } from "../../hooks/useColumns";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { SaleBanner } from "../sales/SaleBanner";
import { useShopFestivals } from "../sales/shopLook";
import { ProductCard, type Sponsorship } from "../catalog/ProductCard";
import { ProductImage } from "../catalog/ProductImage";
import { SkeletonCards } from "../catalog/SkeletonCards";
import { Loading } from "../../components/Skeletons";
import { isPersonal, recentlyViewed, useShopperRecommendations } from "../recommendations/api";
import { onlyDifferent, useReason } from "../recommendations/RecommendationRow";

/** Products in a section and in the row of deals, before the last row is filled. */
const PRODUCTS = 8;
const DEALS = 4;
const SPONSORED_AT = [0, 5]; // DESIGN.md 4: positions 1 and 6, at most 25% of the grid
/** To ask for beyond what a section shows: some are on the festival shelf, in its banner or paid
 * cards already. */
const spare = (columns: number) =>
  fillRows(SHELF_CARDS, columns) + SPARE_CARDS + SPONSORED_AT.length;

/**
 * The home page (DESIGN.md, 2026-12 redesign; ADR 0032). The hero features a collection or sale.
 * It never carries an ad. Paid placements sit only in reserved slots below it, each labelled,
 * and an empty slot collapses. Near a festival its shelf comes first (ADR 0038). No product
 * appears twice on the page: the first row that has it keeps it, and a paid placement always
 * does. A row therefore waits for the rows above, so that no card is taken away again. Only
 * "Recently viewed" may repeat one: it is the shopper's own list.
 */
export function HomePage() {
  // Phones get at most two ad placements (the sponsored cards and one banner): the split
  // banners and the sponsored shop row are not rendered there, so they record no impression.
  const roomy = useMediaQuery("(width >= 40rem)", true);
  const recent = useRecentProducts();
  const ads = useHomeAds();
  const sponsored = ads.data?.sponsored ?? [];
  const brandRow = (roomy && ads.data?.brand_row) || null;
  const paid = [...sponsored.map((s) => s.product), ...(brandRow?.products ?? [])];
  const festivals = useShopFestivals();
  // Both grids wait for the ads (or their failure), so cards never shuffle once shown.
  const shelf = useFestivalShelf(festivals, idsOf(paid), ads.isPending);
  const gifts = shelf ? [...shelf.items, ...shelf.spare] : [];
  const shelved = [...paid, ...gifts.map((gift) => gift.product)];
  const picked = usePicked(sponsored, idsOf(shelved), ads.isPending || !!shelf?.pending);
  const above = [...shelved, ...picked.cards.map((c) => c.product)];
  const deals = useRealDeals(idsOf(above), picked.pending);
  const onDeals = [...above, ...deals.items.map((d) => d.product)];
  const story = useCraftStory(idsOf(onDeals), deals.pending);
  const shown = idsOf([...onDeals, ...story.pieces]);

  return (
    <div className="pb-8 sm:pb-16">
      <HomeHero festivals={festivals} shelf={shelf} />
      <div className="mx-auto max-w-(--page) space-y-4 sm:space-y-9 px-4 sm:px-6">
        <CategoryTiles />
        <ShopFor />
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
        <RealDeals items={deals.items} />
        <CraftStory pieces={story.pieces} />
        <RecentProducts products={recent} />
        {roomy && !ads.data?.leaderboard.length && <PromoStrip />}
        {ads.isPending ? (
          <AdSkeleton className="h-[263px] sm:h-[250px]" />
        ) : (
          ads.data &&
          ads.data.leaderboard.length > 0 && <AdLeaderboard ads={ads.data.leaderboard} />
        )}
        <NewArrivals shown={shown} waiting={story.pending} />
        {roomy && ads.data && (
          <SplitBanners paid={ads.data.split_paid} house={ads.data.split_house} />
        )}
        {brandRow && <SponsoredBrandRow row={brandRow} />}
      </div>
    </div>
  );
}

const idsOf = (products: ProductSummary[]) => new Set(products.map((p) => p.id));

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
 * take positions 1 and 6 only, so organic order is never changed, only shifted. `taken` are the
 * products that are on the page already. */
function usePicked(sponsored: SponsoredProduct[], taken: Set<string>, waiting: boolean) {
  const { t } = useTranslation();
  const columns = useColumns("page");
  const count = fillRows(PRODUCTS, columns);
  const limit = count + spare(columns);
  const me = useCurrentUser();
  const shopper = me.isSuccess && (!me.data || me.data.role === "buyer");
  const recs = useShopperRecommendations(shopper, limit);
  const fromRecs = shopper && !recs.isError;
  const topRated = useProducts({ sort: "rating" }, limit, !me.isPending && !fromRecs);
  const reason = useReason();

  const organic: Card[] = fromRecs
    ? (recs.data?.items ?? []).map((item: Recommendation) => ({
        product: item.product,
        note: reason(item),
      }))
    : (topRated.data?.pages[0]?.items ?? []).map((product) => ({ product }));
  const personal = fromRecs && isPersonal(recs.data?.items ?? []);

  const paid: Card[] = sponsored.map((s) => ({
    product: s.product,
    sponsored: { brand: s.brand, audience: s.audience, token: s.token },
  }));
  const cards = organic.filter((c) => !taken.has(c.product.id)).slice(0, count - paid.length);
  const notes = onlyDifferent(cards.map((c) => c.note));
  cards.forEach((c, i) => (c.note = personal ? notes[i] : undefined));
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

function useRealDeals(taken: Set<string>, waiting: boolean) {
  const deals = useDeals({}, HOME_DEALS);
  const count = fillRows(DEALS, useColumns("page"));
  const items = waiting ? [] : (deals.data?.pages[0]?.items ?? []);
  return {
    items: items.filter((d) => !taken.has(d.product.id)).slice(0, count),
    pending: waiting || deals.isPending,
  };
}

/** Organic, never an ad slot (N8): shown only when some offer really is below its usual price. */
function RealDeals({ items }: { items: DealItem[] }) {
  const { t } = useTranslation();
  if (items.length === 0) return null;
  return (
    <ProductSection id="deals-heading" title={t("deals.title")} viewAll="/deals" rows="swipe">
      {items.map((d) => (
        <DealCard key={d.offer_id} deal={d} />
      ))}
    </ProductSection>
  );
}

/** New things from every category in turn, so that one shop's big delivery doesn't fill the row. */
function NewArrivals({ shown, waiting }: { shown: Set<string>; waiting: boolean }) {
  const { t } = useTranslation();
  const compact = useMediaQuery("(width < 40rem)", false);
  const columns = useColumns("page");
  const full = fillRows(PRODUCTS, columns);
  // Twice as many: the rows above have some of them.
  const query = useProducts({ sort: "varied" }, 2 * full + spare(columns));
  const count = compact ? PRODUCTS / 2 : full;
  const items = (query.data?.pages[0]?.items ?? []).filter((p) => !shown.has(p.id)).slice(0, count);
  return (
    <ProductSection
      id="new-heading"
      title={t("catalog.newArrivals")}
      viewAll="/products?sort=newest"
      rows="swipe"
      count={count}
      pending={query.isPending || waiting}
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
  rows = "home",
  count = PRODUCTS,
  pending = false,
  error = false,
  onRetry,
  children,
}: {
  id: string;
  title: string;
  viewAll?: string;
  rows?: CardRows;
  /** Cards to keep room for while they load. */
  count?: number;
  pending?: boolean;
  error?: boolean;
  onRetry?: () => void;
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
          className="inline-flex min-h-11 shrink-0 items-center text-sm font-semibold text-brand-700 hover:underline"
        >
          {t("catalog.viewAll")}
        </Link>
      </div>
      {pending ? (
        <Loading>
          <SkeletonCards rows={rows} count={count} />
        </Loading>
      ) : error ? (
        <p role="alert" className="surface flex flex-wrap items-center gap-3 p-5 text-stone-700">
          {t("home.loadError")}
          <button type="button" onClick={onRetry} className="btn-secondary">
            {t("home.retry")}
          </button>
        </p>
      ) : (
        <CardGrid rows={rows}>{children}</CardGrid>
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
      className="bg-brass-400 px-4 py-2 text-center text-sm font-medium text-brand-900 print:hidden"
    >
      <p className="mx-auto flex min-h-5 max-w-(--page) flex-wrap items-center justify-center gap-x-2">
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
