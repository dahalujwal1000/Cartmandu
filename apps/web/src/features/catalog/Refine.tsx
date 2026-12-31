import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";

import type { ProductPage } from "../../api/client";
import { formatNumber } from "../../lib/money";
import { sizeName } from "../../lib/options";
import { type ProductFilters, useFacets } from "./api";

type SizeKind = NonNullable<ProductPage["sizes"]>[number]["kind"] | "age";
type Sizes = { kind: SizeKind; sizes: string[] }[];
type Brands = NonNullable<ProductPage["brands"]>;

/** "4 stars and up", and the sizes and brands in these results. */
export function Refine({
  filters,
  onRating,
  onBrand,
  onSize,
}: {
  filters: ProductFilters;
  onRating: (on: boolean) => void;
  onBrand: (brand: string) => void;
  onSize: (size: string) => void;
}) {
  const { t } = useTranslation();
  const facets = useFacets(filters);
  const sizes: Sizes = [...(facets?.sizes ?? []), { kind: "age", sizes: facets?.ages ?? [] }];
  return (
    <div className="flex flex-col items-stretch gap-2 lg:gap-3">
      <SizeFilter found={sizes} chosen={filters.sizes ?? []} onChange={onSize} />
      <label className="flex min-h-11 items-center gap-2.5">
        <input
          type="checkbox"
          checked={filters.minRating === 4}
          onChange={(e) => onRating(e.target.checked)}
          className="h-5 w-5 accent-brand-700"
        />
        {t("catalog.fourUp")}
      </label>
      <BrandFilter found={facets?.brands ?? []} chosen={filters.brands ?? []} onChange={onBrand} />
    </div>
  );
}

/** A filter that folds away. After the first time it stays as the shopper left it. */
function Fold({
  name,
  chosen,
  startOpen,
  children,
}: {
  name: string;
  chosen: number;
  startOpen: boolean;
  children: ReactNode;
}) {
  const { i18n } = useTranslation();
  const [open, setOpen] = useState<boolean>();
  return (
    <details
      className="group min-w-0 border-t border-stone-200 pt-2 lg:w-full lg:border-none lg:pt-0"
      open={open ?? startOpen}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="flex min-h-11 cursor-pointer items-center gap-2 font-medium max-lg:after:ml-auto after:content-['＋'] group-open:after:content-['−']">
        {name}
        {chosen > 0 && (
          <span className="rounded-full bg-brand-800 px-2 text-xs text-white">
            {formatNumber(chosen, i18n.language)}
          </span>
        )}
      </summary>
      {children}
    </details>
  );
}

function kindOf(size: string): SizeKind {
  if (size.startsWith("EU ")) return "shoes";
  if (/ (months|years)$/.test(size)) return "age";
  return /^\d+$/.test(size) ? "waist" : "clothes";
}

/** Keys like the ones on the product page, but several can be on. */
function SizeFilter({
  found,
  chosen,
  onChange,
}: {
  found: Sizes;
  chosen: string[];
  onChange: (size: string) => void;
}) {
  const { t } = useTranslation();
  // A chosen size stays, also when the results no longer have it: it must be possible to undo.
  const groups = (["shoes", "clothes", "waist", "age"] as const)
    .map((kind) => {
      const sizes = found.find((group) => group.kind === kind)?.sizes ?? [];
      const gone = chosen.filter((size) => kindOf(size) === kind && !sizes.includes(size));
      return { kind, sizes: [...sizes, ...gone] };
    })
    .filter(({ sizes }) => sizes.length > 0);
  if (groups.length === 0) return null;

  return (
    <Fold
      name={t("catalog.size")}
      chosen={chosen.length}
      startOpen={groups.length === 1 || chosen.length > 0}
    >
      <div className="space-y-3 pb-2">
        {groups.map(({ kind, sizes }) => (
          <fieldset key={kind}>
            <legend className="text-sm text-stone-600">{t(`catalog.sizes.${kind}`)}</legend>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {sizes.map((size) => (
                <label key={size} className="option">
                  <input
                    type="checkbox"
                    checked={chosen.includes(size)}
                    onChange={() => onChange(size)}
                    className="sr-only"
                  />
                  {sizeName(size.replace(/^EU /, ""), t)}
                </label>
              ))}
            </div>
          </fieldset>
        ))}
      </div>
    </Fold>
  );
}

function BrandFilter({
  found,
  chosen,
  onChange,
}: {
  found: Brands;
  chosen: string[];
  onChange: (brand: string) => void;
}) {
  const { t, i18n } = useTranslation();
  // Keep chosen brands visible even when the facet list no longer holds them.
  const gone = chosen.filter((brand) => !found.some((b) => b.brand === brand));
  const shown = [...found, ...gone.map((brand) => ({ brand, count: 0 }))];
  if (shown.length === 0) return null;

  return (
    <Fold name={t("catalog.brand")} chosen={chosen.length} startOpen={chosen.length > 0}>
      <fieldset className="mt-1 grid gap-x-6 sm:grid-cols-2 lg:grid-cols-1 lg:max-h-60 lg:overflow-y-auto">
        <legend className="sr-only">{t("catalog.brand")}</legend>
        {shown.map(({ brand, count }) => (
          <label key={brand} className="flex min-h-10 items-center gap-2.5">
            <input
              type="checkbox"
              checked={chosen.includes(brand)}
              onChange={() => onChange(brand)}
              className="h-5 w-5 accent-brand-700"
            />
            <span className="min-w-0 wrap-anywhere" lang="en">
              {brand}
            </span>
            {count > 0 && (
              <span className="text-sm text-stone-500">{formatNumber(count, i18n.language)}</span>
            )}
          </label>
        ))}
      </fieldset>
    </Fold>
  );
}
