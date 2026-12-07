import { type FormEvent, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router-dom";

import type { Category, ProductSort } from "../../api/client";
import { categoryName, type ProductFilters, useCategories } from "./api";
import { ProductGrid } from "./ProductGrid";

const SORTS: ProductSort[] = ["relevance", "newest", "price_asc", "price_desc", "name"];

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
  };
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
  const chip = (active: boolean) =>
    `inline-block whitespace-nowrap rounded-full border px-3 py-1.5 text-sm ${
      active
        ? "border-brand-700 bg-brand-700 text-white"
        : "border-stone-300 bg-white text-stone-700 hover:border-brand-600"
    }`;

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-brand-900">{title}</h1>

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
                  className={`${chip(selected.current.slug === sub.slug)} text-xs`}
                  aria-current={selected.current.slug === sub.slug ? "page" : undefined}
                >
                  {categoryName(sub, i18n.language)}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </nav>

      <div className="flex flex-wrap items-end gap-3 rounded-lg border border-stone-200 bg-white p-3">
        <label className="flex flex-col text-sm max-sm:w-full">
          <span className="text-stone-600">{t("catalog.sortBy")}</span>
          <select
            value={filters.sort}
            onChange={(e) =>
              update({ sort: e.target.value === defaultSort ? undefined : e.target.value })
            }
            className="mt-1 rounded-md border border-stone-300 bg-white px-2 py-1.5"
          >
            {sorts.map((sort) => (
              <option key={sort} value={sort}>
                {t(`catalog.sort.${sort}`)}
              </option>
            ))}
          </select>
        </label>
        {/* key resets the inputs when the URL changes (e.g. "Clear"). */}
        <form
          key={`${params.get("min")}-${params.get("max")}`}
          onSubmit={applyPrice}
          className="flex flex-wrap items-end gap-2 max-sm:w-full"
        >
          <label className="flex min-w-0 flex-col text-sm max-sm:flex-1">
            <span className="text-stone-600">{t("catalog.minPrice")}</span>
            <input
              name="min"
              type="number"
              min={0}
              inputMode="numeric"
              defaultValue={params.get("min") ?? ""}
              className="mt-1 w-full rounded-md border border-stone-300 bg-white px-2 py-1.5 sm:w-28"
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
              className="mt-1 w-full rounded-md border border-stone-300 bg-white px-2 py-1.5 sm:w-28"
            />
          </label>
          <button
            type="submit"
            className="rounded-md bg-brand-700 px-4 py-1.5 text-sm font-medium leading-6 text-white hover:bg-brand-900"
          >
            {t("catalog.apply")}
          </button>
          {(params.get("min") || params.get("max")) && (
            <button
              type="button"
              onClick={() => update({ min: undefined, max: undefined })}
              className="px-2 py-1.5 text-sm text-stone-600 underline"
            >
              {t("catalog.clear")}
            </button>
          )}
        </form>
      </div>

      <ProductGrid filters={filters} />
    </div>
  );
}
