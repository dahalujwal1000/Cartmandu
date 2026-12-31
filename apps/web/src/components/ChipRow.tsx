import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";

import { Icon } from "./icons";

const STEP = 0.7; // of what can be seen: something of it stays on the screen
const SLACK = 4; // px; browsers round the place of a scrolled row

/** Chips in one row that is swiped on a phone. Where more of them are hidden, the edge fades and has
 * an arrow. The arrows are for eyes and thumbs: a keyboard and a screen reader reach every chip. */
export function ChipRow({ children }: { children: ReactNode }) {
  const row = useRef<HTMLUListElement>(null);
  const [more, setMore] = useState({ before: false, after: false });

  const look = useCallback(() => {
    const box = row.current;
    if (!box) return;
    const before = box.scrollLeft > SLACK;
    const after = box.scrollLeft + box.clientWidth < box.scrollWidth - SLACK;
    setMore((was) => (was.before === before && was.after === after ? was : { before, after }));
  }, []);

  useEffect(look, [look, children]);
  useEffect(() => {
    const box = row.current;
    if (!box || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(look);
    observer.observe(box);
    for (const chip of box.children) observer.observe(chip); // the font arrives later
    return () => observer.disconnect();
  }, [look, children]);

  const arrow = (side: "before" | "after") =>
    more[side] && (
      <div className="chip-more" data-side={side} aria-hidden="true">
        <button
          type="button"
          tabIndex={-1}
          onClick={() => {
            const box = row.current;
            box?.scrollBy({
              left: Math.round((side === "after" ? STEP : -STEP) * box.clientWidth),
            });
          }}
        >
          <Icon name="chevron" className="size-5" />
        </button>
      </div>
    );

  return (
    <div className="relative">
      <ul ref={row} className="chip-row" onScroll={look}>
        {children}
      </ul>
      {arrow("before")}
      {arrow("after")}
    </div>
  );
}
