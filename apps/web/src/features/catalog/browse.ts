import type { ProductSort } from "../../api/client";

/** How the full list can be sorted without a search ("best match" needs one). */
export const BROWSE_SORTS: ProductSort[] = ["newest", "rating", "price_asc", "price_desc", "name"];

/** Navigation state for `/products`: open the filters at once (they are a drawer on phones). */
export const OPEN_FILTERS = { filters: "open" } as const;

export function wantsFilters(state: unknown): boolean {
  return typeof state === "object" && state !== null && "filters" in state;
}
