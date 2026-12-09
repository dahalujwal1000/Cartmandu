import { useTranslation } from "react-i18next";

import { useReviews } from "./api";
import { Stars } from "./ReviewsSection";

/** Average rating under the product name, linking to the reviews. Nothing until there are any. */
export function RatingLine({ slug }: { slug: string }) {
  const { t, i18n } = useTranslation();
  const reviews = useReviews(slug, "helpful", null);
  const summary = reviews.data?.pages[0]?.summary;
  if (!summary || summary.count === 0 || summary.average == null) return null;
  const average = new Intl.NumberFormat(i18n.language.startsWith("ne") ? "ne-NP" : "en-GB", {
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
