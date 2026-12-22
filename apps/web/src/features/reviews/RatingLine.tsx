import { useTranslation } from "react-i18next";

import type { ProductDetail } from "../../api/client";
import { numberLocale } from "../../lib/money";
import { useReviews } from "./api";
import { Stars } from "./ReviewsSection";

/** Average rating under the product name, linking to the reviews. Nothing until there are any.
 * It starts with the numbers that came with the product, so it has its place from the start. */
export function RatingLine({ product }: { product: ProductDetail }) {
  const { t, i18n } = useTranslation();
  const reviews = useReviews(product.slug, "helpful", null);
  const summary = reviews.data?.pages[0]?.summary ?? {
    count: product.rating_count ?? 0,
    average: product.rating_average,
  };
  if (summary.count === 0 || summary.average == null) return null;
  const average = new Intl.NumberFormat(numberLocale(i18n.language), {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(summary.average);
  return (
    <a
      href="#reviews"
      className="inline-flex min-h-11 items-center gap-2 text-sm text-stone-700 hover:text-brand-800"
    >
      <Stars value={summary.average} size="sm" label={t("reviews.outOf5", { rating: average })} />
      <span className="font-semibold text-stone-900">{average}</span>
      <span className="underline">{t("reviews.countLink", { count: summary.count })}</span>
    </a>
  );
}
