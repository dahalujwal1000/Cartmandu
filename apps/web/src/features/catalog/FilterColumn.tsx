import { type FormEvent, type ReactNode, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { categoryName, findCategory, type ProductFilters, useCategories, useFacets } from "./api";
import { isReversed, readFilters, readPrices, toggled, withParams } from "./browse";
import { Refine } from "./Refine";

/** The full list's address, and where a changed one goes. `priceNote`: the id of the words on the
 * page that already say what is wrong with its prices. */
interface Narrowing {
  params: URLSearchParams;
  onChange: (next: URLSearchParams) => void;
  priceNote?: string;
}

/** From 1024px: the filters beside the products, the same on the full list and on a category's
 * page. Narrower screens have them in a drawer. */
export function FilterColumn({ children, ...narrowing }: Narrowing & { children: ReactNode }) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <aside
      aria-labelledby={id}
      className="space-y-4 lg:row-span-2 lg:border-r lg:border-stone-200 lg:pr-4"
    >
      <h2 id={id} className="font-sans font-semibold">
        {t("catalog.filters")}
      </h2>
      <FilterFields {...narrowing} />
      {children}
    </aside>
  );
}

/** Price, sizes, stars and brands. `onPrice` is called when a price range is taken over. */
export function FilterFields({
  params,
  onChange,
  priceNote,
  onPrice,
}: Narrowing & { onPrice?: () => void }) {
  const { min, max } = readPrices(params);
  return (
    <>
      <PriceFilter
        key={`${min}-${max}`}
        params={params}
        onChange={onChange}
        priceNote={priceNote}
        onPrice={onPrice}
      />
      <Refine
        filters={readFilters(params).filters}
        onRating={(on) => onChange(withParams(params, { rating: on ? "4" : undefined }))}
        onBrand={(brand) => onChange(toggled(params, "brand", brand))}
        onSize={(size) => onChange(toggled(params, "size", size))}
      />
    </>
  );
}

function PriceFilter({
  params,
  onChange,
  priceNote,
  onPrice,
}: Narrowing & { onPrice?: () => void }) {
  const { t } = useTranslation();
  const { min, max, ...link } = readPrices(params);
  const [reversed, setReversed] = useState(link.reversed);
  const [applied, setApplied] = useState(false);
  const ownNote = useId();
  const noted = priceNote !== undefined && !applied;

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const [from, to] = [String(form.get("min") ?? ""), String(form.get("max") ?? "")];
    setApplied(true);
    if (isReversed(from, to)) {
      setReversed(true); // useShowFirstError then takes the reader to the field
      return;
    }
    onPrice?.();
    onChange(withParams(params, { min: from, max: to }));
  }

  return (
    <form id="price-filter" onSubmit={apply} className="flex flex-wrap items-end gap-2">
      {(["min", "max"] as const).map((name) => (
        <label key={name} className="flex min-w-0 flex-col text-sm max-sm:flex-1 lg:flex-1">
          <span className="text-stone-600">{t(`catalog.${name}Price`)}</span>
          <input
            name={name}
            type="number"
            min={0}
            inputMode="numeric"
            defaultValue={name === "min" ? min : max}
            onChange={() => setReversed(false)}
            aria-invalid={reversed || undefined}
            aria-describedby={reversed ? (noted ? priceNote : ownNote) : undefined}
            className="field mt-1 sm:w-32 lg:w-full"
          />
        </label>
      ))}
      {reversed && !noted && (
        <p id={ownNote} role="alert" className="w-full text-sm text-red-700">
          {t("catalog.priceOrder")}
        </p>
      )}
      <button type="submit" className="btn-primary max-lg:hidden lg:w-full">
        {t("catalog.apply")}
      </button>
      {(min || max) && (
        <button
          type="button"
          onClick={() => onChange(withParams(params, { min: undefined, max: undefined }))}
          className="btn px-2 font-medium text-stone-600 underline"
        >
          {t("catalog.clear")}
        </button>
      )}
    </form>
  );
}

const chip = (active: boolean) =>
  `inline-flex min-h-11 items-center whitespace-nowrap rounded-full border px-4 text-sm lg:w-full lg:rounded-lg lg:min-h-9 lg:whitespace-normal lg:px-2 lg:py-1 ${
    active
      ? "border-brand-800 bg-brand-800 font-medium text-white"
      : "border-stone-300 bg-white lg:border-transparent lg:bg-transparent text-stone-800 hover:border-brand-600 hover:text-brand-800"
  }`;

/** The categories with something among the results, and the chosen one. `neighbours`: with the
 * subcategories of the chosen one. */
export function CategoryNav({
  filters,
  hrefOf,
  neighbours = true,
}: {
  filters: ProductFilters;
  hrefOf: (slug?: string) => string;
  neighbours?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const tree = useCategories().data ?? [];
  const facets = useFacets(filters);
  const chosen = findCategory(tree, filters.category);
  // Until a search has answered: only what will stay, so that nothing is taken away again.
  const found = facets ? facets.categories : filters.q ? [] : undefined;
  const has = (slug: string) => !found || found.includes(slug);
  const main = tree.filter((c) => c.slug === chosen?.top.slug || has(c.slug));
  const subs = (neighbours && chosen?.top.children) || [];

  const link = (slug: string, name: string, active: boolean) => (
    <li key={slug}>
      <Link
        to={hrefOf(slug)}
        className={chip(active)}
        aria-current={chosen?.current.slug === slug ? "page" : undefined}
      >
        {name}
      </Link>
    </li>
  );
  return (
    <nav aria-label={t("catalog.categories")} className="space-y-2">
      <ul className="flex flex-wrap gap-2 pb-1 lg:grid lg:gap-0.5">
        <li>
          <Link to={hrefOf()} className={chip(!chosen)} aria-current={chosen ? undefined : "page"}>
            {t("catalog.all")}
          </Link>
        </li>
        {main.map((c) => link(c.slug, categoryName(c, i18n.language), c.slug === chosen?.top.slug))}
      </ul>
      {subs.length > 0 && (
        <ul className="flex flex-wrap gap-2 pb-1" aria-label={t("catalog.subcategories")}>
          {subs
            .filter((c) => c.slug === chosen?.current.slug || has(c.slug))
            .map((c) =>
              link(c.slug, categoryName(c, i18n.language), c.slug === chosen?.current.slug),
            )}
        </ul>
      )}
    </nav>
  );
}
