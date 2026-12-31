import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router-dom";

import { ApiError, type DealItem, type ProductSummary } from "../../api/client";
import { ChipRow } from "../../components/ChipRow";
import { Box, Loading, TitleBox } from "../../components/Skeletons";
import { fillRows, useColumns } from "../../hooks/useColumns";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { usePageTitle } from "../../hooks/usePageTitle";
import { cartErrorKey } from "../cart/errors";
import { categoryName, useCategory, useDeals, useProducts } from "./api";
import { SeeAlso } from "./SeeAlso";
import { CardGrid } from "./CardGrid";
import { DealCard } from "./DealCard";
import { BROWSE_SORTS, OPEN_FILTERS, readFilters } from "./browse";
import { CategoryNav, FilterColumn } from "./FilterColumn";
import { ProductCard } from "./ProductCard";
import { SkeletonCards } from "./SkeletonCards";

/** A category's own page (Nepal roadmap N10): its subcategories, then real deals, top rated
 * and new arrivals in it, each linking to the full filtered list. */
export function CategoryPage() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { slug = "" } = useParams();
  const page = useCategory(slug);
  const phone = useMediaQuery("(width < 40rem)", false);
  usePageTitle(page.data && categoryName(page.data.category, lang));

  if (page.isPending) {
    return (
      <Loading className="space-y-5 sm:space-y-10">
        <div className="space-y-3">
          <TitleBox />
          <div className="chip-row">
            {["w-28", "w-32", "w-24", "w-28"].map((width, i) => (
              <Box key={i} className={`h-11 rounded-full ${width}`} />
            ))}
          </div>
          <Box className="h-11 w-full rounded sm:w-96" />
        </div>
        <Beside column={<Box className="h-96 rounded-xl" />}>
          <SectionBoxes />
        </Beside>
      </Loading>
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
  const list = `/products?category=${category.slug}`;
  const children = category.children ?? [];
  const everything = t("categoryPage.everything", { name });
  const chip =
    "press inline-flex min-h-11 items-center rounded-full border border-stone-300 bg-white px-4 text-sm font-medium hover:border-brand-700 active:border-brand-700 active:bg-stone-200";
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
        <h1 className="text-3xl leading-tight font-bold sm:text-4xl">{name}</h1>
        {(phone || children.length > 0) && (
          <nav aria-label={t("categoryPage.subcategories", { name })}>
            <ChipRow>
              {phone && (
                <li>
                  <Link to={list} aria-label={everything} className={chip}>
                    {t("categoryPage.everythingShort")}
                  </Link>
                </li>
              )}
              {children.map((child) => (
                <li key={child.slug}>
                  <Link to={`/c/${child.slug}`} className={chip}>
                    {categoryName(child, lang)}
                  </Link>
                </li>
              ))}
            </ChipRow>
          </nav>
        )}
        <ListControls
          list={list}
          slug={category.slug}
          everything={phone ? undefined : everything}
        />
      </div>
      <Beside column={<CategoryFilters slug={category.slug} neighbours={!!parent} />}>
        <CategoryProducts slug={category.slug} />
      </Beside>
    </div>
  );
}

/** From 1024px the filters stand to the left of the products, as on the full list. */
function Beside({ column, children }: { column: ReactNode; children: ReactNode }) {
  const narrow = useMediaQuery("(width < 64rem)", false);
  return (
    <div className="lg:grid lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-x-7">
      {!narrow && column}
      <div className="min-w-0 space-y-5 sm:space-y-10">{children}</div>
    </div>
  );
}

/** Any filter leads to the full list of this category, with that filter on. */
function CategoryFilters({ slug, neighbours }: { slug: string; neighbours: boolean }) {
  const navigate = useNavigate();
  const params = new URLSearchParams({ category: slug });
  return (
    <FilterColumn params={params} onChange={(next) => void navigate(`/products?${next}`)}>
      <CategoryNav
        filters={readFilters(params).filters}
        hrefOf={(other) => (other ? `/c/${other}` : "/products")}
        neighbours={neighbours}
      />
    </FilterColumn>
  );
}

/** The way into the full list: all of it, sorted, or with the filters open. Phones have the link
 * to all of it among the subcategories. */
function ListControls({
  list,
  slug,
  everything,
}: {
  list: string;
  slug: string;
  everything?: string;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
      {everything && (
        <Link
          to={list}
          className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-700 hover:underline"
        >
          {everything}
        </Link>
      )}
      <div className="flex min-w-0 gap-3 max-sm:w-full">
        <select
          aria-label={t("catalog.sortBy")}
          value=""
          onChange={(e) => void navigate(`${list}&sort=${e.target.value}`)}
          className="field min-w-0 text-sm max-sm:flex-1"
        >
          <option value="" disabled>
            {t("catalog.sortBy")}
          </option>
          {BROWSE_SORTS.map((sort) => (
            <option key={sort} value={sort}>
              {t(`catalog.sort.${sort}`)}
            </option>
          ))}
        </select>
        <Link to={list} state={OPEN_FILTERS} className="btn-secondary shrink-0 lg:hidden">
          {t("catalog.filters")}
        </Link>
      </div>
      <SeeAlso slug={slug} />
    </div>
  );
}

/** Products in a section and in the row of deals, before the last row is filled. */
const PRODUCTS = 8;
const DEALS = 4;

// Reserve enough candidates to fill each section after removing earlier products.
function CategoryProducts({ slug }: { slug: string }) {
  const { t } = useTranslation();
  const columns = useColumns("filtered");
  const count = fillRows(PRODUCTS, columns);
  const dealCount = fillRows(DEALS, columns);
  const deals = useDeals({ category: slug }, dealCount);
  const rated = useProducts({ category: slug, sort: "rating" }, count + dealCount);
  const newest = useProducts({ category: slug, sort: "varied" }, count * 2 + dealCount);
  const offers = deals.data?.pages[0]?.items ?? [];
  const shown = new Set(offers.map((offer) => offer.product.id));
  const top = (rated.data?.pages[0]?.items ?? [])
    .filter((p) => !shown.has(p.id))
    .slice(0, count - (offers.length < dealCount ? offers.length : 0));
  for (const product of top) shown.add(product.id);
  const fresh = (newest.data?.pages[0]?.items ?? [])
    .filter((p) => !shown.has(p.id))
    .slice(0, count);
  // A row that is not full would leave empty places: they lead the category's own row instead.
  const ownRow = offers.length === dealCount || top.length === 0;
  const leading = ownRow ? [] : offers;
  const hasRatings =
    !leading.length && top.every((p) => p.rating_count && p.rating_average != null);

  if (deals.isPending || rated.isPending || newest.isPending) {
    return (
      <Loading>
        <SectionBoxes />
      </Loading>
    );
  }
  return (
    <>
      {offers.length > 0 && ownRow && (
        <Section id="category-deals" title={t("deals.title")} viewAll="/deals">
          {/* Three columns show three deals, so that no row is left half empty. */}
          <CardGrid className="sm:max-lg:[&>:nth-child(4)]:hidden">
            {offers.map((deal) => (
              <DealCard key={deal.offer_id} deal={deal} />
            ))}
          </CardGrid>
        </Section>
      )}
      {top.length > 0 && (
        <Section
          id="top-rated"
          title={hasRatings ? t("categoryPage.topRated") : t("shopUI.explore")}
          viewAll={hasRatings ? `/products?category=${slug}&sort=rating` : undefined}
        >
          <Cards products={top} deals={leading} />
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

/** A section that is still loading: its heading and one row of cards. */
function SectionBoxes() {
  return (
    <div className="space-y-3 sm:space-y-5">
      <Box className="h-8 w-44 rounded" />
      <SkeletonCards count={DEALS} room="filtered" />
    </div>
  );
}

function Cards({ products, deals = [] }: { products: ProductSummary[]; deals?: DealItem[] }) {
  return (
    <CardGrid>
      {deals.map((deal) => (
        <DealCard key={deal.offer_id} deal={deal} />
      ))}
      {products.map((p) => (
        <ProductCard key={p.id} product={p} />
      ))}
    </CardGrid>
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
            className="inline-flex min-h-11 shrink-0 items-center text-sm font-semibold text-brand-700 hover:underline"
          >
            {t("catalog.viewAll")}
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}
