import { useTranslation } from "react-i18next";

import type { Recommendation } from "../../api/client";
import { categoryName } from "../catalog/api";
import { ProductCard } from "../catalog/ProductCard";

const GRID = "grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 sm:gap-x-6 lg:grid-cols-4";

/** Why a product is shown, in the reader's language. On a product page every model reason
 * points at that product, so the short form leaves its name out. */
export function useReason(here?: string) {
  const { t, i18n } = useTranslation();
  return (item: Recommendation): string => {
    const because = item.because;
    switch (item.reason) {
      case "chosen_together":
      case "similar":
        if (!because) return t(`recommend.short.${item.reason}`);
        return because.slug === here
          ? t(`recommend.short.${item.reason}`)
          : t(`recommend.reasons.${item.reason}`, { name: because.name_en });
      case "more_in_category":
        return t("recommend.reasons.more_in_category", {
          category: categoryName(item.product.category, i18n.language),
        });
      default:
        return t(`recommend.reasons.${item.reason}`);
    }
  };
}

/** A reason worth showing is one that differs from card to card (DESIGN.md 3.5). */
export function onlyDifferent(notes: (string | undefined)[]): (string | undefined)[] {
  return notes.map((note) => (notes.filter((n) => n === note).length > 1 ? undefined : note));
}

export function RecommendationRow({
  id,
  title,
  items,
  here,
  notes = "all",
  className = "",
}: {
  id: string;
  title: string;
  items: Recommendation[];
  /** The product page this row is on, if any. */
  here?: string;
  notes?: "all" | "where-they-differ";
  className?: string;
}) {
  const reason = useReason(here);
  if (items.length === 0) return null;
  const all = items.map(reason);
  const shown = notes === "all" ? all : onlyDifferent(all);
  return (
    <section aria-labelledby={id} className={`space-y-4 ${className}`}>
      <h2 id={id} className="text-2xl font-semibold text-stone-900">
        {title}
      </h2>
      <ul className={GRID}>
        {items.map((item, i) => (
          <ProductCard key={item.product.id} product={item.product} note={shown[i]} />
        ))}
      </ul>
    </section>
  );
}
