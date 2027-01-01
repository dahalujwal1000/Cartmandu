import { useId, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useSearchParams } from "react-router-dom";

import { categoryName, findCategory, PAGE_SIZE, useCategories, useProducts } from "./api";
import { formatNumber } from "../../lib/money";
import { Drawer } from "../../components/Drawer";
import { usePageSize } from "../../hooks/useColumns";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { AS_TYPED, readFilters, readPrices, toggled, wantsFilters, withParams } from "./browse";
import { CategoryNav, FilterColumn, FilterFields } from "./FilterColumn";
import { ProductGrid } from "./ProductGrid";
import { usePageTitle } from "../../hooks/usePageTitle";
import { sizeName } from "../../lib/options";

export function ProductListPage() {
  const { t, i18n } = useTranslation();
  const [params, setParams] = useSearchParams();
  const categories = useCategories();

  const { filters, sorts, defaultSort } = readFilters(params);
  const q = filters.q;
  // What the search was read as when a word of it is misspelled; from the request of the list below.
  const corrected = useProducts(filters, usePageSize(PAGE_SIZE, "filtered")).data?.pages[0]
    ?.corrected;
  const prices = readPrices(params);
  const priceNote = useId();
  const phone = useMediaQuery("(width < 64rem)", false);
  const asked = wantsFilters(useLocation().state);
  const [filterOpen, setFilterOpen] = useState(asked);
  const selected = useMemo(
    () => findCategory(categories.data ?? [], filters.category),
    [categories.data, filters.category],
  );

  const update = (changes: Record<string, string | undefined>) =>
    setParams(withParams(params, changes));
  const categoryHref = (slug?: string) => {
    const query = withParams(params, { category: slug }).toString();
    return query ? `/products?${query}` : "/products";
  };

  function closeFilters() {
    setFilterOpen(false);
    if (asked) setParams(params, { replace: true }); // forgets it, so Back does not open them again
  }

  const categoryTitle = selected
    ? categoryName(selected.current, i18n.language)
    : t("catalog.allProducts");
  const results = corrected
    ? t("search.corrected", { q: corrected })
    : t("search.resultsFor", { q });
  const title = q ? results : categoryTitle;
  usePageTitle(q || selected ? title : undefined);
  const categoriesNav = <CategoryNav filters={filters} hrefOf={categoryHref} />;
  const applied = [
    ...(selected ? [{ label: categoryTitle, remove: () => update({ category: undefined }) }] : []),
    ...(!prices.reversed && (prices.min || prices.max)
      ? [
          {
            label: `${t("catalog.priceFilter")} · ${prices.min || "0"}–${prices.max || "∞"}`,
            remove: () => update({ min: undefined, max: undefined }),
          },
        ]
      : []),
    ...(filters.minRating
      ? [{ label: t("catalog.fourUp"), remove: () => update({ rating: undefined }) }]
      : []),
    ...(filters.sizes ?? []).map((size) => ({
      label: t("catalog.sizeIs", { size: sizeName(size, t) }),
      remove: () => setParams(toggled(params, "size", size)),
    })),
    ...(filters.brands ?? []).map((brand) => ({
      label: brand,
      remove: () => setParams(toggled(params, "brand", brand)),
    })),
  ];
  return (
    <div className="space-y-2 sm:space-y-5">
      <div>
        <h1 className="text-3xl leading-tight font-semibold text-stone-900 sm:text-4xl">{title}</h1>
        {corrected && (
          <Link
            to={`/products?${withParams(params, { [AS_TYPED]: "true" }).toString()}`}
            className="inline-flex min-h-11 items-center font-medium text-brand-700 underline"
          >
            {t("search.asTyped", { q })}
          </Link>
        )}
      </div>

      <div className="lg:grid lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-x-7">
        {!phone && (
          <FilterColumn
            params={params}
            onChange={setParams}
            priceNote={prices.reversed ? priceNote : undefined}
          >
            {categoriesNav}
          </FilterColumn>
        )}
        <div className="min-w-0 space-y-3 sm:space-y-4">
          <div className="browse-controls flex flex-wrap items-end gap-3 sm:justify-end max-sm:sticky max-sm:top-[var(--browse-header-height)] max-sm:z-20 max-sm:bg-stone-50 max-sm:py-2">
            <label className="flex min-w-0 flex-col text-sm max-sm:flex-1 lg:flex-row lg:items-center lg:gap-3">
              <span className="text-stone-600 max-sm:sr-only">{t("catalog.sortBy")}</span>
              <select
                value={filters.sort}
                onChange={(e) =>
                  update({ sort: e.target.value === defaultSort ? undefined : e.target.value })
                }
                className="field sm:mt-1 text-sm sm:w-auto"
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
              <Drawer
                open={filterOpen}
                title={t("catalog.filters")}
                close={closeFilters}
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
                  <FilterFields
                    params={params}
                    onChange={setParams}
                    onPrice={() => setFilterOpen(false)}
                  />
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
            </>
          ) : null}
          {prices.reversed && (
            <p
              id={priceNote}
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-red-800"
            >
              {t("catalog.priceOrder")}
            </p>
          )}
          <h2 className="sr-only">{t("catalog.results")}</h2>
          <ProductGrid filters={filters} room="filtered" />
        </div>
      </div>
    </div>
  );
}
