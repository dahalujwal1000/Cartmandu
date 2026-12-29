import {
  infiniteQueryOptions,
  keepPreviousData,
  queryOptions,
  useInfiniteQuery,
  useQuery,
} from "@tanstack/react-query";
import { usePageSize } from "../../hooks/useColumns";
import categoryNames from "../../i18n/categoryNames.ne.json";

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
  asTyped?: boolean; // do not correct the spelling of q
  category?: string;
  sort?: ProductSort;
  minPrice?: number; // paisa
  maxPrice?: number; // paisa
  minRating?: number;
  brands?: string[];
  sizes?: string[]; // "EU 42": in stock in any of them
  minDiscount?: number; // percent below the printed price (MRP), in stock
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

function productsQuery(filters: ProductFilters, limit: number) {
  return infiniteQueryOptions<ProductPage>({
    queryKey: ["products", filters, limit],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const { data, error, response } = await api.GET("/api/v1/products", {
        params: {
          query: {
            q: filters.q,
            as_typed: filters.asTyped,
            category: filters.category,
            sort: filters.sort,
            min_price: filters.minPrice,
            max_price: filters.maxPrice,
            min_rating: filters.minRating,
            brand: filters.brands?.length ? filters.brands : undefined,
            size: filters.sizes?.length ? filters.sizes : undefined,
            min_discount: filters.minDiscount,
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

export function useProducts(filters: ProductFilters, limit = PAGE_SIZE, enabled = true) {
  return useInfiniteQuery({ ...productsQuery(filters, limit), enabled });
}

/** The brands and sizes in these results, from the same request as the list beside the filters
 * (ProductGrid). While the next results load the old ones stay, so that
 * a filter does not vanish under the finger that pressed it. */
export function useFacets(filters: ProductFilters): ProductPage | undefined {
  const query = useInfiniteQuery({
    ...productsQuery(filters, usePageSize(PAGE_SIZE, "filtered")),
    placeholderData: keepPreviousData,
  });
  return query.data?.pages[0];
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

// The demo catalogue has translated departments, but many subcategories have no name_ne.
const nepaliNames = new Map(Object.entries(categoryNames));

export function categoryName(
  category: { name_en: string; name_ne?: string | null },
  language: string,
): string {
  if (!language.startsWith("ne")) return category.name_en;
  return category.name_ne?.trim() || nepaliNames.get(category.name_en) || category.name_en;
}

/** A category or subcategory by its slug, with the main category it belongs to. */
export function findCategory(tree: Category[], slug: string | undefined) {
  for (const top of tree) {
    if (top.slug === slug) return { top, current: top };
    const child = top.children?.find((c) => c.slug === slug);
    if (child) return { top, current: child };
  }
  return null;
}

export type DealSort = "discount" | "price_asc" | "price_desc";

interface DealFilters {
  category?: string; // with its subcategories (N10)
  sort?: DealSort;
  drop?: "small"; // 5 to 9% below the usual price, instead of the real deals
}

/** Real deals (N8): offers at least 10% below their own 30-day median price. */
export function useDeals(filters: DealFilters = {}, limit = PAGE_SIZE) {
  return useInfiniteQuery<DealPage>({
    queryKey: ["deals", filters, limit],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const { data, error, response } = await api.GET("/api/v1/deals", {
        params: {
          query: { ...filters, cursor: (pageParam as string | null) ?? undefined, limit },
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
