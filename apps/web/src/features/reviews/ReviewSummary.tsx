import { useTranslation } from "react-i18next";

import { numberLocale } from "../../lib/money";
import { Stars } from "./Stars";

/** The average, and how many gave each number of stars; a row filters the list. */
export function ReviewSummary({
  average,
  count,
  stars,
  active,
  onFilter,
}: {
  average: number;
  count: number;
  stars: number[];
  active: number | null;
  onFilter: (rating: number | null) => void;
}) {
  const { t, i18n } = useTranslation();
  const number = new Intl.NumberFormat(numberLocale(i18n.language), {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  return (
    <div className="space-y-4">
      <div className="flex items-end gap-3">
        <p className="font-display text-5xl leading-none font-semibold text-stone-900">
          {number.format(average)}
        </p>
        <div className="space-y-1 pb-0.5">
          <Stars value={average} label={t("reviews.outOf5", { rating: number.format(average) })} />
          <p className="text-sm text-stone-600">{t("reviews.basedOn", { count })}</p>
        </div>
      </div>
      <ul className="space-y-1" aria-label={t("reviews.breakdown")}>
        {[5, 4, 3, 2, 1].map((star) => {
          const n = stars[star - 1] ?? 0;
          const share = count ? Math.round((n / count) * 100) : 0;
          return (
            <li key={star}>
              <button
                type="button"
                aria-pressed={active === star}
                disabled={n === 0}
                onClick={() => onFilter(active === star ? null : star)}
                className="grid min-h-9 w-full grid-cols-[3.2rem_1fr_2.5rem] items-center gap-2 rounded-md px-1 text-sm text-stone-700 hover:bg-stone-100 disabled:cursor-default disabled:hover:bg-transparent aria-pressed:bg-brand-50 aria-pressed:font-semibold aria-pressed:text-brand-900"
              >
                <span className="text-left">{t("reviews.starsShort", { count: star })}</span>
                <span className="h-2 overflow-hidden rounded-full bg-stone-200" aria-hidden="true">
                  <span
                    className="block h-full rounded-full bg-brass-700"
                    style={{ width: `${share}%` }}
                  />
                </span>
                <span className="text-right tabular-nums">
                  <span className="sr-only">
                    {t("reviews.starCount", { count: n, stars: star })}
                  </span>
                  <span aria-hidden="true">{n}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
