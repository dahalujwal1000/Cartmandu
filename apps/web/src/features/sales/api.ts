import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  api,
  toApiError,
  type SaleEventIn,
  type SaleEventOut,
  type SaleOfferIn,
  type SalePageOut,
} from "../../api/client";
import { withSession } from "../cart/api";

/** Festival sales (Nepal roadmap N9, ADR 0034). */

export function useCurrentSales() {
  return useQuery<SaleEventOut[]>({
    queryKey: ["sales", "current"],
    queryFn: async () => {
      // This endpoint declares no error body, so there is no problem detail to convert.
      const { data, response } = await api.GET("/api/v1/sales/current");
      if (!data) throw toApiError(undefined, response.status);
      return data;
    },
    staleTime: 60 * 1000,
  });
}

export function useSale(slug: string) {
  return useQuery<SalePageOut>({
    queryKey: ["sales", "page", slug],
    queryFn: async () => {
      const { data, error, response } = await api.GET("/api/v1/sales/{slug}", {
        params: { path: { slug } },
      });
      if (error || !data) throw toApiError(error, response.status);
      return data;
    },
    retry: false,
  });
}

const sellerSalesKey = ["seller", "sales"] as const;

export function useSellerSales() {
  return useQuery({
    queryKey: sellerSalesKey,
    queryFn: () => withSession(() => api.GET("/api/v1/seller/sales")),
  });
}

export function useOptIn(eventId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: SaleOfferIn) =>
      withSession(() =>
        api.POST("/api/v1/seller/sales/{event_id}/offers", {
          params: { path: { event_id: eventId } },
          body,
        }),
      ),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: sellerSalesKey }),
  });
}

const adminSalesKey = ["admin", "sales"] as const;

export function useAdminSales() {
  return useQuery({
    queryKey: adminSalesKey,
    queryFn: () => withSession(() => api.GET("/api/v1/admin/sales")),
  });
}

export function useCreateSale() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: SaleEventIn) => withSession(() => api.POST("/api/v1/admin/sales", { body })),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adminSalesKey });
      void queryClient.invalidateQueries({ queryKey: ["sales"] });
    },
  });
}

export function useEndSale() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (eventId: string) =>
      withSession(() =>
        api.POST("/api/v1/admin/sales/{event_id}/end", {
          params: { path: { event_id: eventId } },
        }),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adminSalesKey });
      void queryClient.invalidateQueries({ queryKey: ["sales"] });
    },
  });
}

/** A sale's name in the reader's language. */
export function saleName(event: Pick<SaleEventOut, "name_en" | "name_ne">, language: string) {
  return language.startsWith("ne") && event.name_ne ? event.name_ne : event.name_en;
}
