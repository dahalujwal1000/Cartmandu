import { keepPreviousData, useQuery } from "@tanstack/react-query";

import {
  api,
  toApiError,
  type Companion,
  type Recommendation,
  type RecommendationList,
} from "../../api/client";

const VIEWED_KEY = "cartmandu.recentlyViewed";
const MAX_VIEWED = 20; // the API takes at most 20

/** Recently viewed product slugs, newest first. Kept in this browser only; sent with requests
 * for recommendations, never stored on the server. */
export function recentlyViewed(): string[] {
  try {
    const raw = JSON.parse(window.localStorage.getItem(VIEWED_KEY) ?? "[]") as unknown;
    return Array.isArray(raw)
      ? raw.filter((s): s is string => typeof s === "string" && /^[a-z0-9-]{1,160}$/.test(s))
      : [];
  } catch {
    return [];
  }
}

/** Sign-out forgets this browser's viewing history, so the next person here starts fresh. */
export function forgetViewed(): void {
  try {
    window.localStorage.removeItem(VIEWED_KEY);
  } catch {
    // Storage blocked: there is nothing to forget.
  }
}

export function rememberViewed(slug: string): void {
  const next = [slug, ...recentlyViewed().filter((s) => s !== slug)].slice(0, MAX_VIEWED);
  try {
    window.localStorage.setItem(VIEWED_KEY, JSON.stringify(next));
  } catch {
    // Storage full or blocked: recommendations simply use orders and the cart.
  }
}

export function useProductRecommendations(slug: string, limit: number) {
  return useQuery<RecommendationList>({
    queryKey: ["recommendations", "product", slug, limit],
    queryFn: async () => {
      const { data, error, response } = await api.GET("/api/v1/products/{slug}/recommendations", {
        params: { path: { slug }, query: { limit } },
      });
      if (error || !data) throw toApiError(error, response.status);
      return data;
    },
    staleTime: 5 * 60_000,
  });
}

/** Up to two things that go with a product, as cheap as they get beside the chosen offer. */
export function useCompanions(slug: string, offerId: string) {
  return useQuery<Companion[]>({
    queryKey: ["together", slug, offerId],
    queryFn: async () => {
      const { data, error, response } = await api.GET("/api/v1/products/{slug}/together", {
        params: { path: { slug }, query: { offer: offerId } },
      });
      if (!data) throw toApiError(error, response.status);
      return data.items;
    },
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
}

/** Chosen for this shopper, or only what sells well and what is new? */
export function isPersonal(items: Recommendation[]): boolean {
  return items.some((i) => i.reason !== "popular" && i.reason !== "new_arrival");
}

export function useShopperRecommendations(enabled: boolean, limit: number) {
  const seen = recentlyViewed();
  return useQuery<RecommendationList>({
    queryKey: ["recommendations", "shopper", seen, limit],
    queryFn: async () => {
      const { data, error, response } = await api.GET("/api/v1/recommendations", {
        params: { query: { seen, limit } },
      });
      if (error || !data) throw toApiError(error, response.status);
      return data;
    },
    enabled,
    staleTime: 60_000,
  });
}
