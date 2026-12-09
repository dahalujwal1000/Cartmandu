import { useTranslation } from "react-i18next";

import type { PricePoint } from "../../api/client";
import { formatNpr } from "../../lib/money";

const W = 320;
const H = 96;
const PAD = 6;

/** 30-day step line of the lowest offer price per day. The text summary carries the same
 *  information for screen readers, so the SVG itself is decorative. */
export function PriceHistoryChart({ points }: { points: PricePoint[] }) {
  const { t, i18n } = useTranslation();
  if (points.length === 0) return null;

  const prices = points.map((p) => p.price_paisa);
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  const current = prices.at(-1) ?? low;
  const span = high - low || 1;
  const x = (i: number) => PAD + (i * (W - 2 * PAD)) / Math.max(points.length - 1, 1);
  const y = (price: number) =>
    high === low ? H / 2 : PAD + ((high - price) * (H - 2 * PAD)) / span;

  // Step path: a price holds until the next change, which is how prices actually behave.
  const path = prices.map((price, i) =>
    i === 0 ? `M ${x(0)} ${y(price)}` : `H ${x(i)} V ${y(price)}`,
  );
  const d = path.join(" ");

  const fmt = (p: number) => formatNpr(p, i18n.language);

  return (
    <figure className="space-y-2">
      <figcaption className="font-display text-lg font-semibold text-stone-900">
        {t("catalog.priceHistory")}
      </figcaption>
      {/* The line stretches with the box; the end dot is HTML so it stays round at any width. */}
      <div className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="h-24 w-full"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <line
            x1={PAD}
            x2={W - PAD}
            y1={y(low)}
            y2={y(low)}
            className="stroke-stone-300"
            strokeDasharray="3 3"
            vectorEffect="non-scaling-stroke"
          />
          <path
            d={d}
            fill="none"
            className="stroke-brand-600"
            strokeWidth="2"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <span
          aria-hidden="true"
          className="absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand-700 ring-[3px] ring-white"
          style={{
            left: `${(x(prices.length - 1) / W) * 100}%`,
            top: `${(y(current) / H) * 100}%`,
          }}
        />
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
