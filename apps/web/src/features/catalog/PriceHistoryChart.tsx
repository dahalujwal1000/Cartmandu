import { useTranslation } from "react-i18next";

import type { PricePoint } from "../../api/client";
import { formatDay } from "../../lib/dates";
import { formatNpr } from "../../lib/money";
import { priceTicks } from "./priceTicks";

/** 30-day step line of the lowest offer price per day, on a labelled price axis. The text summary
 *  carries the same information for screen readers, so the plot itself is decorative. */
export function PriceHistoryChart({ points }: { points: PricePoint[] }) {
  const { t, i18n } = useTranslation();
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last) return null;

  const prices = points.map((p) => p.price_paisa);
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  const current = last.price_paisa;
  const [bottom, middle, top] = priceTicks(prices);
  // Both axes run from 0 to 100, so the same numbers place the line and the HTML dot.
  const x = (i: number) => (i * 100) / Math.max(points.length - 1, 1);
  const y = (price: number) => ((top - price) * 100) / (top - bottom);

  // Step path: a price holds until the next change, which is how prices actually behave.
  const path = prices
    .map((price, i) => (i === 0 ? `M 0 ${y(price)}` : `H ${x(i)} V ${y(price)}`))
    .join(" ");

  const fmt = (p: number) => formatNpr(p, i18n.language);

  return (
    <figure className="space-y-4">
      <figcaption className="font-display text-lg font-semibold text-stone-900">
        {t("catalog.priceHistory")}
      </figcaption>
      <div
        aria-hidden="true"
        className="grid grid-cols-[auto_1fr] gap-x-2.5 text-xs text-stone-600 tabular-nums"
      >
        {/* One text line taller than the plot, so each amount is centred on its gridline. */}
        <div className="-my-2 flex h-28 flex-col items-end justify-between">
          <span>{fmt(top)}</span>
          <span>{fmt(middle)}</span>
          <span>{fmt(bottom)}</span>
        </div>
        {/* The line stretches with the box; the end dot is HTML so it stays round at any width. */}
        <div className="relative mr-1.5 h-24">
          <svg
            viewBox="0 0 100 100"
            className="h-full w-full overflow-visible"
            preserveAspectRatio="none"
          >
            {[top, middle, bottom].map((tick) => (
              <line
                key={tick}
                x1="0"
                x2="100"
                y1={y(tick)}
                y2={y(tick)}
                className="stroke-stone-200"
                vectorEffect="non-scaling-stroke"
              />
            ))}
            <path
              d={path}
              fill="none"
              className="stroke-brand-600"
              strokeWidth="2"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          <span
            className="absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand-700 ring-[3px] ring-white"
            style={{ left: `${x(prices.length - 1)}%`, top: `${y(current)}%` }}
          />
        </div>
        <div className="col-start-2 mt-2.5 flex justify-between">
          {first !== last && <span>{formatDay(first.day, i18n.language)}</span>}
          <span>{formatDay(last.day, i18n.language)}</span>
        </div>
      </div>
      <dl className="grid grid-cols-3 gap-2 text-sm [&_dd]:money">
        <div>
          <dt className="text-stone-500">{t("catalog.priceNow")}</dt>
          <dd className="font-semibold text-stone-900">{fmt(current)}</dd>
        </div>
        <div>
          <dt className="text-stone-500">{t("catalog.priceLow")}</dt>
          <dd className="font-medium text-stone-800">{fmt(low)}</dd>
        </div>
        <div>
          <dt className="text-stone-500">{t("catalog.priceHigh")}</dt>
          <dd className="font-medium text-stone-800">{fmt(high)}</dd>
        </div>
      </dl>
      <p className="text-xs text-stone-500">{t("catalog.priceHistoryNote")}</p>
    </figure>
  );
}
