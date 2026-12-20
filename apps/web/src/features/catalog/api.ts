import { useInfiniteQuery, useQuery, queryOptions } from "@tanstack/react-query";

import {
  api,
  toApiError,
  type Category,
  type CategoryPage,
  type DealPage,
  type ProductDetail,
  type ProductPage,
  type ProductSort,
} from "../../api/client";

export interface ProductFilters {
  q?: string;
  category?: string;
  sort?: ProductSort;
  minPrice?: number; // paisa
  maxPrice?: number; // paisa
  minRating?: number;
  brands?: string[];
  seller?: string; // a shop slug
}

export const PAGE_SIZE = 24;

export function useCategories() {
  return useQuery<Category[]>({
    queryKey: ["categories"],
    queryFn: async () => {
      // This endpoint declares no error body, so there is no problem detail to convert.
      const { data, response } = await api.GET("/api/v1/categories");
      if (!data) throw toApiError(undefined, response.status);
      return data;
    },
    staleTime: 10 * 60 * 1000, // categories rarely change
  });
}

export function useProducts(filters: ProductFilters, limit = PAGE_SIZE) {
  return useInfiniteQuery<ProductPage>({
    queryKey: ["products", filters, limit],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const { data, error, response } = await api.GET("/api/v1/products", {
        params: {
          query: {
            q: filters.q,
            category: filters.category,
            sort: filters.sort,
            min_price: filters.minPrice,
            max_price: filters.maxPrice,
            min_rating: filters.minRating,
            brand: filters.brands?.length ? filters.brands : undefined,
            seller: filters.seller,
            cursor: (pageParam as string | null) ?? undefined,
            limit,
          },
        },
      });
      if (error || !data) throw toApiError(error, response.status);
      return data;
    },
    getNextPageParam: (last) => last.next_cursor ?? undefined,
  });
}

export function useProduct(slug: string) {
  return useQuery(productQuery(slug));
}
export function productQuery(slug: string) {
  return queryOptions<ProductDetail>({
    queryKey: ["product", slug],
    queryFn: async () => {
      const { data, error, response } = await api.GET("/api/v1/products/{slug}", {
        params: { path: { slug } },
      });
      if (error || !data) throw toApiError(error, response.status);
      if (!Array.isArray(data.variants) || !Array.isArray(data.images)) {
        throw new Error("Incomplete product details");
      }
      return data;
    },
  });
}

/** Category names come in English and (for top-level categories) Nepali. */
export function categoryName(
  category: { name_en: string; name_ne?: string | null },
  language: string,
): string {
  return language.startsWith("ne") && category.name_ne ? category.name_ne : category.name_en;
}

/** Real deals (N8): offers at least 10% below their own 30-day median price; optionally only
 * in one category and its subcategories (N10). */
export type DealSort = "discount" | "price_asc" | "price_desc";
export function useDeals(limit = PAGE_SIZE, category?: string, sort: DealSort = "discount") {
  return useInfiniteQuery<DealPage>({
    queryKey: ["deals", limit, category ?? null, sort],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const { data, error, response } = await api.GET("/api/v1/deals", {
        params: {
          query: { cursor: (pageParam as string | null) ?? undefined, limit, category, sort },
        },
      });
      if (error || !data) throw toApiError(error, response.status);
      return data;
    },
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    staleTime: 5 * 60 * 1000,
  });
}

/** One category with its subcategories and parent (N10). */
export function useCategory(slug: string) {
  return useQuery<CategoryPage>({
    queryKey: ["category", slug],
    queryFn: async () => {
      const { data, error, response } = await api.GET("/api/v1/categories/{slug}", {
        params: { path: { slug } },
      });
      if (error || !data) throw toApiError(error, response.status);
      return data;
    },
    retry: false,
    staleTime: 10 * 60 * 1000,
  });
}
