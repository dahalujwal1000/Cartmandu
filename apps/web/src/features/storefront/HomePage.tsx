import type { ReactNode } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { MoneyThread } from "../../components/MoneyThread";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { useCurrentUser } from "../auth/api";
import { categoryName, useCategories } from "../catalog/api";
import { ProductGrid } from "../catalog/ProductGrid";
import { useShopperRecommendations } from "../recommendations/api";
import { RecommendationRow } from "../recommendations/RecommendationRow";
import { SearchBox } from "../search/SearchBox";

/** Shown as an example only: real codes reach the buyer when the rider arrives. */
const EXAMPLE_CODE = "482017";

/**
 * Starting points under the hero search. Each opens a real list: one search, and categories
 * that exist in the catalogue (a missing category is skipped rather than linking to a 404).
 * They are suggestions, not a popularity ranking: there is no sales data to rank by.
 */
const STARTERS: { key: string; to: string; category?: string }[] = [
  { key: "shoes", to: "/products?q=shoes" },
  {
    key: "electronics",
    to: "/products?category=electronic-devices",
    category: "electronic-devices",
  },
  { key: "groceries", to: "/products?category=groceries-pets", category: "groceries-pets" },
  { key: "home", to: "/products?category=home-lifestyle", category: "home-lifestyle" },
];

export function HomePage() {
  const { t, i18n } = useTranslation();
  const categories = useCategories();
  const known = new Set(categories.data?.map((c) => c.slug));
  const starters = STARTERS.filter((s) => !s.category || known.has(s.category));
  // From 640px the promises close the hero; on phones they wait below New arrivals, so the
  // products are not pushed a screen and a half down by lines the steps card already says.
  const wide = useMediaQuery("(min-width: 640px)", true);

  return (
    <div>
      {/* The promise, the search and the three steps share the indigo shell. The indigo focus
          ring vanishes on indigo, so focus here is brass, as on the header's logo. */}
      <section
        aria-labelledby="home-heading"
        className="bg-brand-900 text-white [&_:focus-visible]:outline-brass-300"
      >
        <div className="mx-auto max-w-6xl px-4">
          <div className="grid gap-x-16 gap-y-8 pt-5 pb-8 sm:pt-12 sm:pb-12 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:items-center lg:pt-16 lg:pb-14">
            <div className="min-w-0">
              <h1
                id="home-heading"
                className="max-w-[15ch] text-[2.15rem] leading-[1.08] font-semibold tracking-[-0.02em] text-balance sm:text-[3.4rem] sm:leading-[1.04] lg:text-[3.6rem]"
              >
                {/* Brass marks the condition the seller's money waits on. */}
                <Trans
                  i18nKey="home.headline"
                  components={{ accent: <span className="text-brass-300" /> }}
                />
              </h1>
              <p className="mt-4 max-w-[34rem] text-[1.05rem] leading-relaxed text-pretty text-brand-100 sm:mt-5 sm:text-lg">
                {t("home.lede")}
              </p>
              <div className="mt-6 max-w-[36rem]">
                <SearchBox variant="hero" />
              </div>
              {/* Wraps rather than scrolls, so "Browse all" is never off screen on a phone. */}
              <ul
                aria-label={t("home.startersLabel")}
                className="mt-4 flex flex-wrap items-center gap-2"
              >
                <li
                  aria-hidden="true"
                  className="hidden shrink-0 pr-1 text-sm text-brand-200 sm:block"
                >
                  {t("home.startersTitle")}
                </li>
                {starters.map((s) => (
                  <li key={s.key} className="shrink-0">
                    <Link
                      to={s.to}
                      className="inline-flex min-h-11 items-center rounded-full border border-brand-700 px-4 text-[0.95rem] whitespace-nowrap text-brand-50 hover:border-brand-400 hover:bg-white/5"
                    >
                      {t(`home.starters.${s.key}`)}
                    </Link>
                  </li>
                ))}
                <li className="shrink-0">
                  <Link
                    to="/products"
                    className="group inline-flex min-h-11 items-center gap-1.5 px-1 text-[0.95rem] font-semibold whitespace-nowrap text-white underline decoration-brand-400 underline-offset-4 hover:decoration-white"
                  >
                    {t("home.browseAll")}
                    <svg
                      viewBox="0 0 16 16"
                      className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M3 8h10m0 0-4-4m4 4-4 4" />
                    </svg>
                  </Link>
                </li>
              </ul>
            </div>

            <aside
              aria-labelledby="how-heading"
              className="max-w-[36rem] overflow-hidden rounded-2xl border border-brand-800 bg-white/[0.035] lg:w-full lg:max-w-[28rem] lg:justify-self-end"
            >
              <div className="px-5 pt-5 pb-6 sm:px-7 sm:pt-7">
                <h2 id="how-heading" className="text-lg font-semibold text-brass-300 sm:text-xl">
                  {t("home.howTitle")}
                </h2>
                <MoneyThread
                  orientation="vertical"
                  example
                  current={2}
                  className="mt-5"
                  steps={[
                    {
                      key: "order",
                      label: t("home.steps.order"),
                      detail: t("home.steps.orderDetail"),
                    },
                    {
                      key: "door",
                      label: t("home.steps.door"),
                      detail: t("home.steps.doorDetail"),
                    },
                    {
                      key: "code",
                      label: t("home.steps.code"),
                      detail: t("home.steps.codeDetail"),
                    },
                  ]}
                />
              </div>
              {/* A band across the card's foot, not a box inside it. */}
              <div className="border-t border-brand-800 bg-brand-950/60 px-5 py-4 sm:px-7">
                <p className="text-[0.8rem] font-medium text-brand-200">
                  {t("home.steps.exampleCode")}
                </p>
                <p
                  role="img"
                  aria-label={`${t("home.steps.exampleCode")}: ${EXAMPLE_CODE.split("").join(" ")}`}
                  className="mt-2.5 flex gap-1.5"
                >
                  {/* Filled and borderless, so the digits read as printed, not as boxes to type in. */}
                  {EXAMPLE_CODE.split("").map((digit, index) => (
                    <span
                      key={index}
                      className="money flex h-12 max-w-11 flex-1 items-center justify-center rounded-md bg-brass-300/[0.13] font-display text-[1.5rem] font-semibold text-brass-200"
                    >
                      {digit}
                    </span>
                  ))}
                </p>
              </div>
            </aside>
          </div>

          {wide && (
            <Promises tone="shell" className="grid-cols-3 border-t border-brand-800 pt-7 pb-14" />
          )}
        </div>
      </section>

      <div className="mx-auto max-w-6xl space-y-12 px-4 pt-8 pb-14 sm:space-y-14 sm:pt-12">
        <PickedForYou />

        <section aria-labelledby="new-heading" className="space-y-4">
          <div className="flex items-baseline justify-between gap-4">
            <h2 id="new-heading" className="text-2xl font-semibold text-stone-900">
              {t("catalog.newArrivals")}
            </h2>
            <Link
              to="/products"
              className="inline-flex min-h-11 items-center text-[0.95rem] font-semibold text-brand-700 hover:underline"
            >
              {t("catalog.viewAll")}
            </Link>
          </div>
          <ProductGrid filters={{ sort: "newest" }} limit={8} paged={false} />
        </section>

        {!wide && (
          <section aria-labelledby="promises-heading" className="space-y-4">
            <h2 id="promises-heading" className="text-2xl font-semibold text-stone-900">
              {t("home.promisesLabel")}
            </h2>
            <Promises tone="paper" />
          </section>
        )}

        {categories.data && categories.data.length > 0 && (
          <section aria-labelledby="categories-heading" className="space-y-4">
            <h2 id="categories-heading" className="text-2xl font-semibold text-stone-900">
              {t("catalog.shopByCategory")}
            </h2>
            {/* One scrolling row on phones; a wrapping set of names on wider screens. */}
            <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
              {categories.data.map((cat) => (
                <li key={cat.slug} className="shrink-0">
                  <Link
                    to={`/products?category=${cat.slug}`}
                    className="inline-flex min-h-11 items-center rounded-full border border-stone-300 bg-white px-4 text-[0.95rem] whitespace-nowrap text-stone-800 hover:border-brand-600 hover:text-brand-800"
                  >
                    {categoryName(cat, i18n.language)}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}

type Tone = "shell" | "paper";

/** The three promises: on the indigo shell under the hero, or on paper on phones. */
/** Shown once a shopper has bought, carted or viewed something: until then the list would only
 * repeat New arrivals. Sellers, riders and admins do not shop, so they are not asked. */
function PickedForYou() {
  const { t } = useTranslation();
  const me = useCurrentUser();
  const shops = me.isSuccess && (!me.data || me.data.role === "buyer");
  const picks = useShopperRecommendations(shops);
  const items = picks.data?.items ?? [];
  const personal = items.some((i) => i.reason !== "popular" && i.reason !== "new_arrival");
  if (!personal) return null;
  return <RecommendationRow id="picks-heading" title={t("recommend.forYou")} items={items} />;
}

function Promises({ tone, className = "" }: { tone: Tone; className?: string }) {
  const { t } = useTranslation();
  return (
    <ul aria-label={t("home.promisesLabel")} className={`grid gap-x-10 gap-y-5 ${className}`}>
      <Pledge
        tone={tone}
        icon={<ShieldIcon />}
        money
        title={t("home.promises.held")}
        detail={t("home.promises.heldDetail")}
      />
      <Pledge
        tone={tone}
        icon={<TruckIcon />}
        title={t("home.promises.delivery")}
        detail={t("home.promises.deliveryDetail")}
      />
      <Pledge
        tone={tone}
        icon={<CompareIcon />}
        title={t("home.promises.compare")}
        detail={t("home.promises.compareDetail")}
      />
    </ul>
  );
}

/** One promise. Only the money promise is drawn in brass. */
function Pledge({
  tone,
  icon,
  title,
  detail,
  money = false,
}: {
  tone: Tone;
  icon: ReactNode;
  title: string;
  detail: string;
  money?: boolean;
}) {
  const shell = tone === "shell";
  const tile = shell
    ? `bg-white/[0.06] ${money ? "text-brass-300" : "text-brand-200"}`
    : `border border-stone-200 bg-white ${money ? "text-brass-700" : "text-brand-700"}`;
  return (
    <li className="flex items-start gap-3.5">
      <span
        aria-hidden="true"
        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${tile}`}
      >
        {icon}
      </span>
      <span className="block pt-0.5">
        <span className={`block font-semibold ${shell ? "text-white" : "text-stone-900"}`}>
          {title}
        </span>
        <span
          className={`mt-0.5 block text-sm leading-normal text-pretty ${shell ? "text-brand-200" : "text-stone-600"}`}
        >
          {detail}
        </span>
      </span>
    </li>
  );
}

const iconProps = {
  viewBox: "0 0 24 24",
  className: "h-[1.375rem] w-[1.375rem]",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

function ShieldIcon() {
  return (
    <svg {...iconProps}>
      <path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6l8-3z" />
      <path d="M9 12l2 2 4-4" />
    </svg>
  );
}

function TruckIcon() {
  return (
    <svg {...iconProps}>
      <path d="M3 6h11v10H3z" />
      <path d="M14 10h4l3 3v3h-7" />
      <circle cx="7" cy="18" r="1.8" />
      <circle cx="17" cy="18" r="1.8" />
    </svg>
  );
}

/** Two offers side by side: comparing sellers on one page. */
function CompareIcon() {
  return (
    <svg {...iconProps}>
      <rect x="3" y="5" width="7.5" height="14" rx="1.5" />
      <rect x="13.5" y="5" width="7.5" height="14" rx="1.5" />
      <path d="M5.5 9.5h2.5M16 9.5h2.5M5.5 13h2.5M16 13h2.5" />
    </svg>
  );
}
