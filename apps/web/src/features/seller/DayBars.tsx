import { useId, useState, type KeyboardEvent, type PointerEvent } from "react";
import { useTranslation } from "react-i18next";

import { axisTicks } from "../../lib/axisTicks";
import { formatDay } from "../../lib/dates";

interface Props {
  /** Every day of the window, oldest first; the last one is today. */
  points: { day: string; value: number }[];
  /** What is counted, as shown to the reader ("Views"). */
  measure: string;
  /** A value in words ("12 views"). */
  read: (value: number) => string;
  /** The bare value, for the scale and the table. */
  format: (value: number) => string;
}

/** One bar a day, with a scale. The line above gives the total, or one day: the one under the
 *  mouse, under a finger that slides along, or chosen with the arrow keys. Screen readers also
 *  get the figures as a table. */
export function DayBars({ points, measure, read, format }: Props) {
  const { t, i18n } = useTranslation();
  const title = useId();
  const [picked, setPicked] = useState<number | null>(null);
  const last = points.length - 1;
  const ticks = axisTicks(Math.max(0, ...points.map((p) => p.value)));
  const top = ticks.at(-1) ?? 1;
  const total = points.reduce((sum, p) => sum + p.value, 0);
  const day = (index: number) => formatDay(points[index]?.day ?? "", i18n.language);
  const reading = (index: number) => `${day(index)} · ${read(points[index]?.value ?? 0)}`;
  const pick = (index: number) => setPicked(Math.min(last, Math.max(0, index)));

  function onPointer(event: PointerEvent<HTMLDivElement>) {
    const plot = event.currentTarget.getBoundingClientRect();
    pick(Math.floor(((event.clientX - plot.left) / plot.width) * points.length));
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.altKey || event.ctrlKey || event.metaKey) return; // a browser shortcut, such as Back
    const from = picked ?? last;
    const next = {
      ArrowLeft: from - 1,
      ArrowDown: from - 1,
      ArrowRight: from + 1,
      ArrowUp: from + 1,
      Home: 0,
      End: last,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    pick(next);
  }

  return (
    <div className="min-w-0">
      <h2 id={title} className="panel-title">
        {t("seller.analytics.graphs.byDay", { measure })}
      </h2>
      <p className="mt-0.5 min-h-5 text-sm text-stone-600">
        {picked === null
          ? t("seller.analytics.graphs.window", { value: read(total), n: points.length })
          : reading(picked)}
      </p>
      <div className="mt-4 grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-1.5 text-xs text-stone-600">
        <div
          aria-hidden="true"
          className="money -my-2 flex flex-col-reverse justify-between text-right leading-4"
        >
          {ticks.map((tick) => (
            <span key={tick}>{format(tick)}</span>
          ))}
        </div>
        <div
          role="slider"
          tabIndex={0}
          aria-labelledby={title}
          aria-valuemin={1}
          aria-valuemax={points.length}
          aria-valuenow={(picked ?? last) + 1}
          aria-valuetext={reading(picked ?? last)}
          onKeyDown={onKeyDown}
          onFocus={() => setPicked((index) => index ?? last)}
          onBlur={() => setPicked(null)}
          onPointerDown={onPointer}
          onPointerMove={onPointer}
          onPointerLeave={(event) => event.pointerType === "mouse" && setPicked(null)}
          onPointerCancel={() => setPicked(null)} // the finger scrolls the page instead
          className="relative flex h-36 touch-pan-y border-b border-stone-400 focus-visible:outline-offset-2 lg:h-48"
        >
          {ticks.slice(1).map((tick) => (
            <span
              key={tick}
              className="absolute inset-x-0 border-t border-stone-200"
              style={{ bottom: `${(tick / top) * 100}%` }}
            />
          ))}
          {points.map((p, index) => (
            <span
              key={p.day}
              className={`relative flex min-w-0 flex-1 items-end justify-center ${index === picked ? "bg-brand-700/8" : ""}`}
            >
              {p.value > 0 && (
                <span
                  className={`min-h-[3px] w-3/4 max-w-8 rounded-t-[3px] ${index === picked ? "bg-brass-600" : "bg-brand-700"}`}
                  style={{ height: `${(p.value / top) * 100}%` }}
                />
              )}
            </span>
          ))}
        </div>
        <div aria-hidden="true" className="col-start-2 flex justify-between">
          <span>{day(0)}</span>
          <span>{t("seller.overview.today")}</span>
        </div>
      </div>
      <div className="sr-only">
        <table aria-labelledby={title}>
          <thead>
            <tr>
              <th scope="col">{t("seller.overview.day")}</th>
              <th scope="col">{measure}</th>
            </tr>
          </thead>
          <tbody>
            {points.map(
              (p, index) =>
                p.value > 0 && (
                  <tr key={p.day}>
                    <th scope="row">{day(index)}</th>
                    <td>{format(p.value)}</td>
                  </tr>
                ),
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
