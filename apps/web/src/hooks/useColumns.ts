import { useState } from "react";

import { useMediaQuery } from "./useMediaQuery";

/** Products in a row on a small computer (and as counted on phones), on a laptop from 1280px and
 * on a big screen from 1536px. The classes in catalog/CardGrid.tsx draw the same rows. */
const COLUMNS = {
  /** A list with the whole page to itself. */
  page: [4, 5, 6],
  /** A list beside the column of filters. */
  filtered: [4, 4, 5],
  /** A list on a page to read or pay on, which stays narrower on a big screen. */
  reading: [4, 5, 5],
} as const;

export type Room = keyof typeof COLUMNS;

/**
 * How many products stand in a row, for a page that must know how many to ask for. Below 1024px
 * there are two or three, and the answer is four: the counts made for four suit phones too.
 */
export function useColumns(room: Room): number {
  const laptop = useMediaQuery("(width >= 80rem)", false);
  const big = useMediaQuery("(width >= 96rem)", false);
  return COLUMNS[room][big ? 2 : laptop ? 1 : 0];
}

/** This many products, or the few more that fill the last row. */
export function fillRows(count: number, columns: number): number {
  return Math.ceil(count / columns) * columns;
}

/** How many products a list with "Load more" gets at a time. It keeps its first answer, so that
 * zooming or resizing the window does not throw away what was loaded. */
export function usePageSize(count: number, room: Room): number {
  const columns = useColumns(room);
  const [size] = useState(() => fillRows(count, columns));
  return size;
}
