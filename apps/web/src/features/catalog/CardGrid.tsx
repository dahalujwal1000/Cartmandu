import type { ComponentPropsWithoutRef, ReactNode } from "react";

/* From 1024px on: four in a row, then five and six. A row grows only where the screen is wide
 * (xl, 2xl) and the list has the room for it (@min, of the box around it), so the same list has
 * fewer beside the filters than on a full page. hooks/useColumns.ts knows the same numbers. */
const WIDE = "lg:grid-cols-4 xl:@min-[68rem]:grid-cols-5 2xl:@min-[84rem]:grid-cols-6";

/** The home page shows bigger cards on a tablet. */
const HOME = `grid grid-cols-2 gap-x-4 gap-y-7 sm:gap-x-6 sm:max-lg:[grid-template-columns:repeat(auto-fill,minmax(240px,1fr))] ${WIDE}`;

/** How product cards stand in rows (DESIGN.md, Layout). They need a parent with `@container`. */
const ROWS = {
  shop: `grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 sm:gap-x-6 ${WIDE}`,
  home: HOME,
  /** The home page's shorter rows: one row to swipe on a phone (styles/phone.css). */
  swipe: `swipe-row ${HOME}`,
};

export type CardRows = keyof typeof ROWS;

type Props = ComponentPropsWithoutRef<"ul"> & {
  rows?: CardRows;
};

/** A list of product cards: every shopping page uses this one. */
export function CardGrid({ rows = "shop", className = "", ...list }: Props) {
  return (
    <div className="@container">
      <ul {...list} className={`${ROWS[rows]} ${className}`} />
    </div>
  );
}

/** The same rows for cards that are still loading, which are no list yet. */
export function LoadingGrid({ rows = "shop", children }: { rows?: CardRows; children: ReactNode }) {
  return (
    <div className="@container">
      <div className={ROWS[rows]}>{children}</div>
    </div>
  );
}
