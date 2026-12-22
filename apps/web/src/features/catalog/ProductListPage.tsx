import { type FormEvent, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router-dom";

import type { Category, ProductSort } from "../../api/client";
import { categoryName, type ProductFilters, useCategories, useProducts } from "./api";
import { formatNumber } from "../../lib/money";
import { Drawer } from "../../components/Drawer";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { ProductGrid } from "./ProductGrid";
import { usePageTitle } from "../../hooks/usePageTitle";

const SORTS: ProductSort[] = ["relevance", "newest", "rating", "price_asc", "price_desc", "name"];

/** URL prices are whole rupees (readable, shareable); the API takes paisa. */
function rupeesParam(value: string | null): number | undefined {
  if (!value) return undefined;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : undefined;
}

function findCategory(tree: Category[], slug: string | undefined) {
  for (const top of tree) {
    if (top.slug === slug) return { top, current: top };
    const child = top.children?.find((c) => c.slug === slug);
    if (child) return { top, current: child };
  }
  return null;
}

export function ProductListPage() {
  const { t, i18n } = useTranslation();
  const [params, setParams] = useSearchParams();
  const categories = useCategories();

  const q = params.get("q")?.trim() || undefined;
  // "Best match" only means something with a search; otherwise newest is the default.
  const sorts = q ? SORTS : SORTS.filter((s) => s !== "relevance");
  const defaultSort: ProductSort = q ? "relevance" : "newest";
  const sortParam = params.get("sort") as ProductSort | null;
  const filters: ProductFilters = {
    q,
    category: params.get("category") ?? undefined,
    sort: sortParam && sorts.includes(sortParam) ? sortParam : defaultSort,
    minPrice: rupeesParam(params.get("min")),
    maxPrice: rupeesParam(params.get("max")),
    minRating: params.get("rating") === "4" ? 4 : undefined,
    brands: params.getAll("brand").filter(Boolean),
  };
  const hasPrice = Boolean(params.get("min") || params.get("max"));
  const phone = useMediaQuery("(width < 64rem)", false);
  const [filterOpen, setFilterOpen] = useState(false);
  const selected = useMemo(
    () => findCategory(categories.data ?? [], filters.category),
    [categories.data, filters.category],
  );

  function update(changes: Record<string, string | undefined>) {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next);
  }

  function toggleBrand(brand: string) {
    const next = new URLSearchParams(params);
    const current = next.getAll("brand");
    next.delete("brand");
    const chosen = current.includes(brand)
      ? current.filter((b) => b !== brand)
      : [...current, brand];
    for (const b of chosen) next.append("brand", b);
    setParams(next);
  }

  function categoryHref(slug?: string) {
    const next = new URLSearchParams(params);
    if (slug) next.set("category", slug);
    else next.delete("category");
    const query = next.toString();
    return query ? `/products?${query}` : "/products";
  }

  function applyPrice(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setFilterOpen(false);
    update({ min: String(form.get("min") ?? ""), max: String(form.get("max") ?? "") });
  }

  const categoryTitle = selected
    ? categoryName(selected.current, i18n.language)
    : t("catalog.allProducts");
  const title = q ? t("search.resultsFor", { q }) : categoryTitle;
  usePageTitle(q || selected ? title : undefined);
  const chip = (active: boolean) =>
    `inline-flex min-h-11 items-center whitespace-nowrap rounded-full border px-4 text-[0.95rem] lg:w-full lg:rounded-lg lg:min-h-9 lg:whitespace-normal lg:px-2 lg:py-1 lg:text-sm ${
      active
        ? "border-brand-800 bg-brand-800 font-medium text-white"
        : "border-stone-300 bg-white lg:border-transparent lg:bg-transparent text-stone-800 hover:border-brand-600 hover:text-brand-800"
    }`;

  const categoriesNav = (
    <nav aria-label={t("catalog.categories")} className="space-y-2">
      <ul className="flex flex-wrap gap-2 pb-1 [scrollbar-width:none] lg:grid lg:gap-0.5 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
        <li>
          <Link
            to={categoryHref()}
            className={chip(!selected)}
            aria-current={!selected ? "page" : undefined}
          >
            {t("catalog.all")}
          </Link>
        </li>
        {(categories.data ?? []).map((cat) => (
          <li key={cat.slug}>
            <Link
              to={categoryHref(cat.slug)}
              className={chip(selected?.top.slug === cat.slug)}
              aria-current={selected?.current.slug === cat.slug ? "page" : undefined}
            >
              {categoryName(cat, i18n.language)}
            </Link>
          </li>
        ))}
      </ul>
      {selected && (selected.top.children?.length ?? 0) > 0 && (
        <ul
          className="flex flex-wrap gap-2 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0"
          aria-label={t("catalog.subcategories")}
        >
          {selected.top.children?.map((sub) => (
            <li key={sub.slug}>
              <Link
                to={categoryHref(sub.slug)}
                className={`${chip(selected.current.slug === sub.slug)} min-h-10 text-sm`}
                aria-current={selected.current.slug === sub.slug ? "page" : undefined}
              >
                {categoryName(sub, i18n.language)}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </nav>
  );
  const priceForm = (
    <form
      id="price-filter"
      key={`${params.get("min")}-${params.get("max")}`}
      onSubmit={applyPrice}
      className="flex flex-wrap items-end gap-2"
    >
      <label className="flex min-w-0 flex-col text-sm max-sm:flex-1 lg:flex-1">
        <span className="text-stone-600">{t("catalog.minPrice")}</span>
        <input
          name="min"
          type="number"
          min={0}
          inputMode="numeric"
          defaultValue={params.get("min") ?? ""}
          className="field mt-1 sm:w-32 lg:w-full"
        />
      </label>
      <label className="flex min-w-0 flex-col text-sm max-sm:flex-1 lg:flex-1">
        <span className="text-stone-600">{t("catalog.maxPrice")}</span>
        <input
          name="max"
          type="number"
          min={0}
          inputMode="numeric"
          defaultValue={params.get("max") ?? ""}
          className="field mt-1 sm:w-32 lg:w-full"
        />
      </label>
      <button type="submit" className="btn-primary max-lg:hidden lg:w-full">
        {t("catalog.apply")}
      </button>
      {hasPrice && (
        <button
          type="button"
          onClick={() => update({ min: undefined, max: undefined })}
          className="btn px-2 font-medium text-stone-600 underline"
        >
          {t("catalog.clear")}
        </button>
      )}
    </form>
  );
  const refine = (
    <RefineRow
      filters={filters}
      onRating={(on) => update({ rating: on ? "4" : undefined })}
      onBrand={toggleBrand}
    />
  );
  const applied = [
    ...(selected ? [{ label: categoryTitle, remove: () => update({ category: undefined }) }] : []),
    ...(hasPrice
      ? [
          {
            label:
              t("catalog.priceFilter") +
              " · " +
              (params.get("min") || "0") +
              "–" +
              (params.get("max") || "∞"),
            remove: () => update({ min: undefined, max: undefined }),
          },
        ]
      : []),
    ...(filters.minRating
      ? [{ label: t("catalog.fourUp"), remove: () => update({ rating: undefined }) }]
      : []),
    ...(filters.brands ?? []).map((brand) => ({ label: brand, remove: () => toggleBrand(brand) })),
  ];
  return (
    <div className="space-y-5">
      <h1 className="text-[1.85rem] leading-tight font-semibold text-stone-900 sm:text-4xl">
        {title}
      </h1>

      <div className="lg:grid lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-x-7">
        {!phone && (
          <aside className="space-y-4 lg:row-span-2 lg:border-r lg:border-stone-200 lg:pr-4">
            <h2 className="hidden font-sans font-semibold lg:block">{t("catalog.filters")}</h2>
            {priceForm}
            {refine}
            {categoriesNav}
          </aside>
        )}
        <div className="min-w-0 space-y-4">
          <div className="browse-controls flex flex-wrap items-end gap-3 sm:justify-end max-sm:sticky max-sm:top-[var(--browse-header-height)] max-sm:z-20 max-sm:bg-stone-50 max-sm:py-2">
            <label className="flex min-w-0 flex-col text-sm max-sm:flex-1 lg:flex-row lg:items-center lg:gap-3">
              <span className="text-stone-600 max-sm:sr-only">{t("catalog.sortBy")}</span>
              <select
                value={filters.sort}
                onChange={(e) =>
                  update({ sort: e.target.value === defaultSort ? undefined : e.target.value })
                }
                className="field sm:mt-1 text-[0.95rem] sm:w-auto"
              >
                {sorts.map((sort) => (
                  <option key={sort} value={sort}>
                    {t(`catalog.sort.${sort}`)}
                  </option>
                ))}
              </select>
            </label>
            {phone ? (
              <button
                type="button"
                aria-haspopup="dialog"
                className="btn-secondary"
                onClick={() => setFilterOpen(true)}
              >
                {t("catalog.filters")}
                {applied.length > 0 && " (" + formatNumber(applied.length, i18n.language) + ")"}
              </button>
            ) : null}
          </div>
          {phone ? (
            <>
              {applied.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {applied.map(({ label, remove }, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={remove}
                      className="chip max-w-full whitespace-normal"
                      aria-label={t("catalog.unfilter", { label })}
                    >
                      {label} ×
                    </button>
                  ))}
                </div>
              )}
              {filterOpen && (
                <Drawer
                  title={t("catalog.filters")}
                  close={() => setFilterOpen(false)}
                  footer={
                    <button type="submit" form="price-filter" className="btn-primary w-full">
                      {t("catalog.showResults")}
                    </button>
                  }
                >
                  <div
                    className="space-y-5 p-4"
                    onClick={(event) => {
                      if ((event.target as HTMLElement).closest("a")) setFilterOpen(false);
                    }}
                  >
                    {priceForm}
                    {refine}
                    <details className="group border-t border-stone-200 pt-2">
                      <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 font-medium after:content-['＋'] group-open:after:content-['−']">
                        {t("catalog.categories")}
                        {selected && (
                          <span className="ml-auto text-sm text-brand-700">{categoryTitle}</span>
                        )}
                      </summary>
                      {categoriesNav}
                    </details>
                  </div>
                </Drawer>
              )}
            </>
          ) : null}
          <h2 className="sr-only">{t("catalog.results")}</h2>
          <ProductGrid filters={filters} />
        </div>
      </div>
    </div>
  );
}

/** "4 stars and up" and the brands in these results (first page of the same query, cached). */
function RefineRow({
  filters,
  onRating,
  onBrand,
}: {
  filters: ProductFilters;
  onRating: (on: boolean) => void;
  onBrand: (brand: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const products = useProducts(filters);
  const brands = products.data?.pages[0]?.brands ?? [];
  const chosen = filters.brands ?? [];
  // Keep chosen brands visible even when the facet list no longer holds them.
  const shown = [
    ...brands,
    ...chosen
      .filter((b) => !brands.some((x) => x.brand === b))
      .map((b) => ({ brand: b, count: 0 })),
  ];

  return (
    <div className="flex flex-col items-stretch gap-2 lg:gap-3">
      <label className="flex min-h-11 items-center gap-2.5">
        <input
          type="checkbox"
          checked={filters.minRating === 4}
          onChange={(e) => onRating(e.target.checked)}
          className="h-5 w-5 accent-brand-700"
        />
        {t("catalog.fourUp")}
      </label>
      {shown.length > 0 && (
        <details
          className="group min-w-0 border-t border-stone-200 pt-2 lg:w-full lg:border-none lg:pt-0"
          open={chosen.length > 0}
        >
          <summary className="flex min-h-11 cursor-pointer items-center gap-2 font-medium max-lg:after:ml-auto after:content-['＋'] group-open:after:content-['−']">
            {t("catalog.brand")}
            {chosen.length > 0 && (
              <span className="rounded-full bg-brand-800 px-2 text-xs text-white">
                {formatNumber(chosen.length, i18n.language)}
              </span>
            )}
          </summary>
          <fieldset className="mt-1 grid gap-x-6 sm:grid-cols-2 lg:grid-cols-1 lg:max-h-60 lg:overflow-y-auto">
            <legend className="sr-only">{t("catalog.brand")}</legend>
            {shown.map(({ brand, count }) => (
              <label key={brand} className="flex min-h-10 items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={chosen.includes(brand)}
                  onChange={() => onBrand(brand)}
                  className="h-5 w-5 accent-brand-700"
                />
                <span className="min-w-0 wrap-anywhere" lang="en">
                  {brand}
                </span>
                {count > 0 && (
                  <span className="text-sm text-stone-500">
                    {formatNumber(count, i18n.language)}
                  </span>
                )}
              </label>
            ))}
          </fieldset>
        </details>
      )}
    </div>
  );
}
