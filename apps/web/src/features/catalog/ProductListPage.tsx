import { type FormEvent, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router-dom";

import type { Category, ProductSort } from "../../api/client";
import { categoryName, type ProductFilters, useCategories, useProducts } from "./api";
import { formatNumber } from "../../lib/money";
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
  // Phones open the price filter on demand; wider screens always show it.
  const [priceOpen, setPriceOpen] = useState(hasPrice);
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
    update({ min: String(form.get("min") ?? ""), max: String(form.get("max") ?? "") });
  }

  const categoryTitle = selected
    ? categoryName(selected.current, i18n.language)
    : t("catalog.allProducts");
  const title = q ? t("search.resultsFor", { q }) : categoryTitle;
  usePageTitle(q || selected ? title : undefined);
  const chip = (active: boolean) =>
    `inline-flex min-h-11 items-center whitespace-nowrap rounded-full border px-4 text-[0.95rem] ${
      active
        ? "border-brand-800 bg-brand-800 font-medium text-white"
        : "border-stone-300 bg-white text-stone-800 hover:border-brand-600 hover:text-brand-800"
    }`;

  return (
    <div className="space-y-5">
      <h1 className="text-[1.85rem] leading-tight font-semibold text-stone-900 sm:text-4xl">
        {title}
      </h1>

      <nav aria-label={t("catalog.categories")} className="space-y-2">
        <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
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
            className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0"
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

      <div className="flex flex-wrap items-end gap-x-4 gap-y-3 border-y border-stone-200 py-3">
        <label className="flex flex-col text-sm max-sm:flex-1">
          <span className="text-stone-600">{t("catalog.sortBy")}</span>
          <select
            value={filters.sort}
            onChange={(e) =>
              update({ sort: e.target.value === defaultSort ? undefined : e.target.value })
            }
            className="field mt-1 text-[0.95rem] sm:w-auto"
          >
            {sorts.map((sort) => (
              <option key={sort} value={sort}>
                {t(`catalog.sort.${sort}`)}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          aria-expanded={priceOpen}
          aria-controls="price-filter"
          onClick={() => setPriceOpen((open) => !open)}
          className="btn-secondary sm:hidden"
        >
          {t("catalog.priceFilter")}
          {hasPrice && <span className="h-2 w-2 rounded-full bg-brand-700" aria-hidden="true" />}
        </button>
        {/* key resets the inputs when the URL changes (e.g. "Clear"). */}
        <form
          id="price-filter"
          key={`${params.get("min")}-${params.get("max")}`}
          onSubmit={applyPrice}
          className={`${priceOpen ? "flex" : "hidden"} flex-wrap items-end gap-2 max-sm:w-full sm:flex`}
        >
          <label className="flex min-w-0 flex-col text-sm max-sm:flex-1">
            <span className="text-stone-600">{t("catalog.minPrice")}</span>
            <input
              name="min"
              type="number"
              min={0}
              inputMode="numeric"
              defaultValue={params.get("min") ?? ""}
              className="field mt-1 sm:w-32"
            />
          </label>
          <label className="flex min-w-0 flex-col text-sm max-sm:flex-1">
            <span className="text-stone-600">{t("catalog.maxPrice")}</span>
            <input
              name="max"
              type="number"
              min={0}
              inputMode="numeric"
              defaultValue={params.get("max") ?? ""}
              className="field mt-1 sm:w-32"
            />
          </label>
          <button type="submit" className="btn-primary max-sm:flex-1">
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
      </div>

      <RefineRow
        filters={filters}
        onRating={(on) => update({ rating: on ? "4" : undefined })}
        onBrand={toggleBrand}
      />

      <h2 className="sr-only">{t("catalog.results")}</h2>
      <ProductGrid filters={filters} />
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
    <div className="flex flex-wrap items-start gap-x-6 gap-y-3">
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
        <details className="group" open={chosen.length > 0}>
          <summary className="flex min-h-11 cursor-pointer items-center gap-2 font-medium">
            {t("catalog.brand")}
            {chosen.length > 0 && (
              <span className="rounded-full bg-brand-800 px-2 text-xs text-white">
                {formatNumber(chosen.length, i18n.language)}
              </span>
            )}
          </summary>
          <fieldset className="mt-1 grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
            <legend className="sr-only">{t("catalog.brand")}</legend>
            {shown.map(({ brand, count }) => (
              <label key={brand} className="flex min-h-10 items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={chosen.includes(brand)}
                  onChange={() => onBrand(brand)}
                  className="h-5 w-5 accent-brand-700"
                />
                <span lang="en">{brand}</span>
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
