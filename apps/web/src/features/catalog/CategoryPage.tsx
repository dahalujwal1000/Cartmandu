import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";

import { ApiError, type ProductSummary } from "../../api/client";
import { cartErrorKey } from "../cart/errors";
import { categoryName, useCategory, useDeals, useProducts } from "./api";
import { DealCard } from "./DealCard";
import { ProductCard } from "./ProductCard";

const GRID = "grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 sm:gap-x-6 lg:grid-cols-4";

/** A category's own page (Nepal roadmap N10): its subcategories, then real deals, top rated
 * and new arrivals in it, each linking to the full filtered list. */
export function CategoryPage() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { slug = "" } = useParams();
  const page = useCategory(slug);

  if (page.isPending) {
    return (
      <div aria-busy="true" className="h-60 animate-pulse rounded-xl bg-stone-200">
        <p className="sr-only">{t("common.loading")}</p>
      </div>
    );
  }
  if (page.isError) {
    const missing = page.error instanceof ApiError && page.error.problem.status === 404;
    return (
      <div className="surface space-y-3 p-6">
        <p role="alert" className="text-stone-700">
          {missing ? t("categoryPage.notFound") : t(cartErrorKey(page.error))}
        </p>
        <Link to="/products" className="btn-secondary">
          {t("categoryPage.all")}
        </Link>
      </div>
    );
  }

  const { category, parent } = page.data;
  const name = categoryName(category, lang);
  const children = category.children ?? [];
  return (
    <div className="space-y-5 sm:space-y-10">
      <div className="space-y-3">
        {parent && (
          <Link
            to={`/c/${parent.slug}`}
            className="text-sm font-semibold text-brand-700 hover:underline"
          >
            {categoryName(parent, lang)}
          </Link>
        )}
        <h1 className="text-[1.85rem] leading-tight font-bold sm:text-4xl">{name}</h1>
        {children.length > 0 && (
          <nav aria-label={t("categoryPage.subcategories", { name })}>
            <ul className="flex flex-wrap gap-2">
              {children.map((child) => (
                <li key={child.slug}>
                  <Link
                    to={`/c/${child.slug}`}
                    className="inline-flex min-h-11 items-center rounded-full border border-stone-300 bg-white px-4 text-sm font-medium hover:border-brand-700"
                  >
                    {categoryName(child, lang)}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}
        <Link
          to={`/products?category=${category.slug}`}
          className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-700 hover:underline"
        >
          {t("categoryPage.everything", { name })}
        </Link>
      </div>
      <CategoryProducts slug={category.slug} />
    </div>
  );
}

const ROW_SIZE = 8;
const DEAL_COUNT = 4;

// Reserve enough candidates to fill each section after removing earlier products.
function CategoryProducts({ slug }: { slug: string }) {
  const { t } = useTranslation();
  const deals = useDeals(DEAL_COUNT, slug);
  const rated = useProducts({ category: slug, sort: "rating" }, ROW_SIZE + DEAL_COUNT);
  const newest = useProducts({ category: slug, sort: "newest" }, ROW_SIZE * 2 + DEAL_COUNT);
  const offers = deals.data?.pages[0]?.items ?? [];
  const shown = new Set(offers.map((offer) => offer.product.id));
  const top = (rated.data?.pages[0]?.items ?? [])
    .filter((p) => !shown.has(p.id))
    .slice(0, ROW_SIZE);
  for (const product of top) shown.add(product.id);
  const fresh = (newest.data?.pages[0]?.items ?? [])
    .filter((p) => !shown.has(p.id))
    .slice(0, ROW_SIZE);
  const hasRatings = top.every((p) => p.rating_count && p.rating_average != null);

  if (deals.isPending || rated.isPending || newest.isPending) {
    return (
      <div aria-busy="true" className="h-48 animate-pulse rounded-xl bg-stone-200">
        <span className="sr-only">{t("common.loading")}</span>
      </div>
    );
  }
  return (
    <>
      {offers.length > 0 && (
        <Section id="category-deals" title={t("deals.title")} viewAll="/deals">
          <ul className={GRID}>
            {offers.map((deal) => (
              <DealCard key={deal.offer_id} deal={deal} />
            ))}
          </ul>
        </Section>
      )}
      {top.length > 0 && (
        <Section
          id="top-rated"
          title={hasRatings ? t("categoryPage.topRated") : t("shopUI.explore")}
          viewAll={hasRatings ? `/products?category=${slug}&sort=rating` : undefined}
        >
          <Cards products={top} />
        </Section>
      )}
      {fresh.length > 0 && (
        <Section
          id="new-arrivals"
          title={t("catalog.newArrivals")}
          viewAll={`/products?category=${slug}&sort=newest`}
        >
          <Cards products={fresh} />
        </Section>
      )}
      {rated.isError || newest.isError ? (
        <p role="alert" className="text-red-700">
          {t("home.loadError")}
        </p>
      ) : !offers.length && !top.length && !fresh.length ? (
        <p className="text-stone-600">{t("categoryPage.empty")}</p>
      ) : null}
    </>
  );
}

function Cards({ products }: { products: ProductSummary[] }) {
  return (
    <ul className={GRID}>
      {products.map((p) => (
        <ProductCard key={p.id} product={p} />
      ))}
    </ul>
  );
}

function Section({
  id,
  title,
  viewAll,
  children,
}: {
  id: string;
  title: string;
  viewAll?: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <section aria-labelledby={id} className="space-y-3 sm:space-y-5">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id={id} className="text-xl sm:text-2xl leading-snug font-bold text-stone-900">
          {title}
        </h2>
        {viewAll && (
          <Link
            to={viewAll}
            className="inline-flex min-h-11 shrink-0 items-center text-[0.875rem] font-semibold text-brand-700 hover:underline"
          >
            {t("catalog.viewAll")}
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}
