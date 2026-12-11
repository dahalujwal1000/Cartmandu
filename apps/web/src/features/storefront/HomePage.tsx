import type { ReactNode } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { OrderStatus, OrderSummary, ProductSummary, Recommendation } from "../../api/client";
import { formatNpr } from "../../lib/money";
import { AdLeaderboard, AdSkeleton, SplitBanners, SponsoredBrandRow } from "../ads/AdSlots";
import { useHomeAds, type SponsoredProduct } from "../ads/api";
import { useCurrentUser } from "../auth/api";
import { categoryName, useCategories, useDeals, useProducts } from "../catalog/api";
import { DealNote } from "../catalog/DealNote";
import { SaleBanner } from "../sales/SaleBanner";
import { ProductCard, type Sponsorship } from "../catalog/ProductCard";
import { ProductImage } from "../catalog/ProductImage";
import { useOrders } from "../orders/api";
import { useShopperRecommendations } from "../recommendations/api";
import { useReason } from "../recommendations/RecommendationRow";

/** Shown as an example only: real codes reach the buyer when the rider arrives. */
const EXAMPLE_CODE = "482017";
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
  const ads = useHomeAds();
  const sponsored = ads.data?.sponsored ?? [];
  // The grid waits for the ads (or their failure), so cards never shuffle once shown.
  const picked = usePicked(sponsored, ads.isPending);
  const shown = new Set(picked.cards.map((c) => c.product.id));
  for (const p of ads.data?.brand_row?.products ?? []) shown.add(p.id);

  return (
    <div className="pb-16">
      <Hero />
      <div className="mx-auto max-w-[1180px] space-y-12 px-4 sm:px-6">
        <SaleBanner />
        <CategoryTiles />
        {ads.isPending ? (
          <AdSkeleton className="h-[190px]" />
        ) : (
          ads.data &&
          ads.data.leaderboard.length > 0 && <AdLeaderboard ads={ads.data.leaderboard} />
        )}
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
        {ads.data && <SplitBanners paid={ads.data.split_paid} house={ads.data.split_house} />}
        {ads.data?.brand_row && <SponsoredBrandRow row={ads.data.brand_row} />}
        <RealDeals />
        <NewArrivals exclude={shown} />
      </div>
    </div>
  );
}

// --- Hero (no ads, ever) -----------------------------------------------------------------------

function Hero() {
  const { t } = useTranslation();
  return (
    <section
      aria-labelledby="home-heading"
      className="bg-brand-900 text-white [&_:focus-visible]:outline-brass-300"
    >
      <div className="mx-auto flex max-w-[1180px] flex-wrap items-center gap-12 px-4 pt-10 pb-24 sm:px-6">
        <div className="flex min-w-0 flex-[1_1_500px] flex-col items-start gap-[18px]">
          <p className="rounded-full border border-navy-line px-3 py-1 text-[0.8125rem] text-brand-100">
            {t("home.hero.pill")}
          </p>
          <h1
            id="home-heading"
            className="text-[2.125rem] leading-[1.12] font-black text-balance sm:text-[3.125rem]"
          >
            <Trans
              i18nKey="home.hero.title"
              components={{ accent: <span className="text-brass-400" /> }}
            />
          </h1>
          <p className="max-w-[500px] text-lg leading-normal text-pretty text-brand-100">
            {t("home.hero.sub")}
          </p>
          <div className="flex flex-wrap gap-3">
            <Link
              to="/products"
              className="inline-flex min-h-11 items-center rounded-[10px] bg-brass-400 px-[26px] py-[13px] font-semibold text-brand-900 hover:bg-brass-300"
            >
              {t("home.hero.start")}
            </Link>
            <a
              href="#how-it-works"
              className="inline-flex min-h-11 items-center rounded-[10px] border border-[#6a6ba0] px-[26px] py-[13px] font-semibold text-white hover:bg-white/5"
            >
              {t("home.hero.how")}
            </a>
          </div>
          <ul className="flex flex-wrap gap-x-5 gap-y-2 text-[0.875rem] text-brand-100">
            {(["price", "compare", "cod"] as const).map((k) => (
              <li key={k} className="inline-flex items-center gap-1.5">
                <Tick className="h-4 w-4 text-brass-400" />
                {t(`home.hero.ticks.${k}`)}
              </li>
            ))}
          </ul>
        </div>
        <HeroOrderCard />
      </div>
    </section>
  );
}

/** Orders still on their way: the hero card follows the newest of these. */
const ACTIVE: OrderStatus[] = [
  "PAYMENT_PENDING",
  "PAID_HELD",
  "COD_PENDING",
  "SHIPPED",
  "DELIVERED_AWAITING_OTP",
];

/** The hero's order card: the shopper's own newest active order if there is one, otherwise a
 * labelled example. The delivery code itself never appears for a real order: it is texted to
 * the buyer when the rider arrives and stored only as a hash (ADR 0007). */
function HeroOrderCard() {
  const me = useCurrentUser();
  const shopper = !!me.data && me.data.role === "buyer";
  const orders = useOrders(shopper);
  const active = shopper
    ? orders.data?.pages[0]?.items.find((o) => ACTIVE.includes(o.status))
    : undefined;
  return (
    <div id="how-it-works" className="relative w-full max-w-[420px] flex-[0_1_420px] scroll-mt-24">
      {active ? <YourOrderCard order={active} /> : <OrderDemoCard />}
    </div>
  );
}

function OrderCardShell({
  headingId,
  heading,
  tag,
  tagTone,
  aside,
  thumb,
  title,
  sub,
  footer,
  children,
}: {
  headingId: string;
  heading: string;
  tag: string;
  tagTone: string;
  aside: ReactNode;
  thumb: ReactNode;
  title: string;
  sub: string;
  footer: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={headingId}
      className="rounded-[18px] bg-white px-6 py-[22px] text-stone-900 shadow-[var(--shadow-float)]"
    >
      <h2 id={headingId} className="sr-only">
        {heading}
      </h2>
      <p className="flex items-center justify-between gap-3 text-[0.8125rem] text-stone-600">
        <span className={`rounded-full px-2.5 py-0.5 font-semibold ${tagTone}`}>{tag}</span>
        {aside}
      </p>
      <div className="mt-3 flex items-center gap-3 border-b border-[#eee8db] pb-4">
        <span
          aria-hidden="true"
          className="flex h-[52px] w-[52px] shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#dfeeea] text-[#0e3b3a]"
        >
          {thumb}
        </span>
        <span className="min-w-0">
          <span className="line-clamp-2 block text-[0.95rem] font-semibold">{title}</span>
          <span className="block text-[0.8125rem] text-stone-600">{sub}</span>
        </span>
      </div>
      <ol className="mt-4 space-y-3 text-[0.875rem]">{children}</ol>
      <div className="-mx-6 mt-5 -mb-[22px] flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-b-[18px] border-t border-juniper-100 bg-juniper-50 px-6 py-3 text-[0.875rem] font-semibold text-juniper-800">
        {footer}
      </div>
    </section>
  );
}

function Held({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2">
      <svg
        viewBox="0 0 24 24"
        className="h-4 w-4 shrink-0"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <rect x="5" y="11" width="14" height="10" rx="2" />
        <path d="M8 11V8a4 4 0 0 1 8 0v3" />
      </svg>
      {children}
    </span>
  );
}

/** A fixed example of the escrow flow (not a real order): money held until the code. */
function OrderDemoCard() {
  const { t, i18n } = useTranslation();
  const price = formatNpr(249_900, i18n.language);
  return (
    <OrderCardShell
      headingId="demo-heading"
      heading={t("home.demo.heading")}
      tag={t("home.demo.example")}
      tagTone="bg-brass-50 text-brass-900"
      aside={<span>{t("home.demo.notReal")}</span>}
      thumb={<TileIcon name="sports-outdoor" />}
      title={t("home.demo.product")}
      sub={t("home.demo.sold", { price })}
      footer={<Held>{t("home.demo.held")}</Held>}
    >
      <Step state="done">{t("home.demo.step1", { price })}</Step>
      <Step state="done">{t("home.demo.step2")}</Step>
      <Step state="now" number={3}>
        <span className="font-semibold">{t("home.demo.step3")}</span>
        <span
          role="img"
          aria-label={`${t("home.demo.codeLabel")}: ${EXAMPLE_CODE.split("").join(" ")}`}
          className="mt-2 flex gap-1.5"
        >
          {EXAMPLE_CODE.split("").map((d, i) => (
            <span
              key={i}
              aria-hidden="true"
              className="flex h-[42px] w-9 items-center justify-center rounded-md bg-brand-900 font-display text-xl font-bold text-white"
            >
              {d}
            </span>
          ))}
        </span>
      </Step>
      <Step state="next">{t("home.demo.step4")}</Step>
    </OrderCardShell>
  );
}

/** The shopper's own order, with the same four steps as the example. */
function YourOrderCard({ order }: { order: OrderSummary }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const price = formatNpr(order.total_paisa, lang);
  const cod = order.payment_method === "cod";
  const item = order.first_item;
  const name = item ? (lang === "ne" && item.name_ne ? item.name_ne : item.name_en) : order.number;
  const more = order.item_count - (item?.quantity ?? 0);
  const shipped = order.status === "SHIPPED" || order.status === "DELIVERED_AWAITING_OTP";
  const atDoor = order.status === "DELIVERED_AWAITING_OTP";
  const unpaid = order.status === "PAYMENT_PENDING";
  return (
    <OrderCardShell
      headingId="your-order-heading"
      heading={t("home.yours.heading", { number: order.number })}
      tag={t("home.yours.tag")}
      tagTone="bg-brand-50 text-brand-800"
      aside={<span className="font-medium whitespace-nowrap">{order.number}</span>}
      thumb={
        item?.image ? (
          <ProductImage image={item.image} size="thumb" className="h-full w-full" />
        ) : (
          <TileIcon name="sports-outdoor" />
        )
      }
      title={more > 0 ? t("home.yours.andMore", { name, count: more }) : name}
      sub={t("home.yours.sold", { price, seller: order.seller_name })}
      footer={
        <>
          <Held>
            {unpaid
              ? t("home.yours.notPaid")
              : cod
                ? t("home.yours.codHeld")
                : t("home.yours.held", { price })}
          </Held>
          <Link to={`/orders/${order.id}`} className="inline-flex min-h-11 items-center underline">
            {t("home.yours.track")}
          </Link>
        </>
      }
    >
      {unpaid ? (
        <Step state="now" number={1}>
          <span className="font-semibold">{t("home.yours.step1Pending", { price })}</span>
          <span className="mt-1 text-[0.8125rem] text-stone-600">
            {t("home.yours.pendingNote")}
          </span>
        </Step>
      ) : (
        <Step state="done">
          {cod ? t("home.yours.step1Cod", { price }) : t("home.demo.step1", { price })}
        </Step>
      )}
      <Step state={shipped ? "done" : unpaid ? "next" : "now"} number={2}>
        <span className={shipped || unpaid ? "" : "font-semibold"}>{t("home.yours.step2")}</span>
      </Step>
      <Step state={shipped ? "now" : "next"} number={3}>
        <span className={shipped ? "font-semibold" : ""}>
          {atDoor ? t("orders.atDoorTitle") : t("home.yours.step3")}
        </span>
        {shipped && (
          <span className="mt-1 text-[0.8125rem] text-stone-600">
            {atDoor ? t("orders.atDoorNote") : t("orders.codeComing")}
            {atDoor && cod && ` ${t("orders.atDoorCash", { amount: price })}.`}
          </span>
        )}
      </Step>
      <Step state="next">{t("home.demo.step4")}</Step>
    </OrderCardShell>
  );
}

function Step({
  state,
  number,
  children,
}: {
  state: "done" | "now" | "next";
  number?: number;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const dot =
    state === "done"
      ? "bg-juniper-700 text-white"
      : state === "now"
        ? "bg-brass-400 text-brand-900 font-bold"
        : "border-2 border-stone-300 text-stone-600";
  return (
    <li className={`flex gap-3 ${state === "next" ? "text-stone-600" : ""}`}>
      <span
        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs ${dot}`}
      >
        {state === "done" ? <Tick className="h-3.5 w-3.5" /> : state === "now" ? number : null}
        <span className="sr-only">{t(`home.demo.state.${state}`)}</span>
      </span>
      <span className="flex min-w-0 flex-col pt-0.5">{children}</span>
    </li>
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
      className="relative -mt-[60px] rounded-2xl bg-white p-[18px] shadow-[var(--shadow-tile)]"
    >
      {categories.isPending ? (
        <div aria-busy="true" className="h-[104px] animate-pulse rounded-xl bg-stone-100">
          <span className="sr-only">{t("common.loading")}</span>
        </div>
      ) : (
        <ul className="flex snap-x snap-mandatory gap-2 overflow-x-auto [scrollbar-width:none] sm:grid sm:[grid-template-columns:repeat(auto-fit,minmax(120px,1fr))] sm:overflow-visible">
          {tiles.map((tile) => (
            <li key={tile.slug} className="w-[112px] shrink-0 snap-start sm:w-auto">
              <Link
                to={`/products?category=${tile.slug}`}
                className="flex flex-col items-center gap-2 rounded-xl px-1.5 py-3 text-center text-[0.875rem] leading-tight font-medium text-stone-900 hover:bg-stone-50"
              >
                <span
                  aria-hidden="true"
                  className="flex h-[52px] w-[52px] items-center justify-center rounded-full"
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
        <ProductCard key={d.product.id} product={d.product} footer={<DealNote deal={d} />} />
      ))}
    </ProductSection>
  );
}

function NewArrivals({ exclude }: { exclude: Set<string> }) {
  const { t } = useTranslation();
  const query = useProducts({ sort: "newest" }, 16);
  const items = (query.data?.pages[0]?.items ?? []).filter((p) => !exclude.has(p.id)).slice(0, 8);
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
