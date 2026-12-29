import type { ProductSort } from "../../api/client";
import type { ProductFilters } from "./api";

/** How the full list can be sorted without a search ("best match" needs one). */
export const BROWSE_SORTS: ProductSort[] = ["newest", "rating", "price_asc", "price_desc", "name"];

/** Navigation state for `/products`: open the filters at once (they are a drawer on phones). */
export const OPEN_FILTERS = { filters: "open" } as const;

export function wantsFilters(state: unknown): boolean {
  return typeof state === "object" && state !== null && "filters" in state;
}

/** In the address of a search whose spelling should not be corrected. */
export const AS_TYPED = "as_typed";

/** URL prices are whole rupees (readable, shareable); the API takes paisa. */
function rupeesParam(value: string | null): number | undefined {
  if (!value) return undefined;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : undefined;
}

/** What the address of the full list asks for, and the sorts it can choose from. */
export function readFilters(params: URLSearchParams) {
  const q = params.get("q")?.trim() || undefined;
  // "Best match" only means something with a search; otherwise newest is the default.
  const sorts: ProductSort[] = q ? ["relevance", ...BROWSE_SORTS] : BROWSE_SORTS;
  const defaultSort: ProductSort = q ? "relevance" : "newest";
  const sort = params.get("sort") as ProductSort | null;
  const filters: ProductFilters = {
    q,
    asTyped: params.get(AS_TYPED) === "true" || undefined,
    category: params.get("category") ?? undefined,
    sort: sort && sorts.includes(sort) ? sort : defaultSort,
    minPrice: rupeesParam(params.get("min")),
    maxPrice: rupeesParam(params.get("max")),
    minRating: params.get("rating") === "4" ? 4 : undefined,
    brands: params.getAll("brand").filter(Boolean),
    sizes: params.getAll("size").filter(Boolean),
  };
  return { filters, sorts, defaultSort };
}

/** The same address with some values changed; undefined or empty takes one away. */
export function withParams(params: URLSearchParams, changes: Record<string, string | undefined>) {
  const next = new URLSearchParams(params);
  for (const [key, value] of Object.entries(changes)) {
    if (value) next.set(key, value);
    else next.delete(key);
  }
  return next;
}

/** Several brands or sizes can be on at once. */
export function toggled(params: URLSearchParams, key: "brand" | "size", value: string) {
  const next = new URLSearchParams(params);
  const before = next.getAll(key);
  const after = before.includes(value) ? before.filter((v) => v !== value) : [...before, value];
  next.delete(key);
  for (const v of after) next.append(key, v);
  return next;
}
