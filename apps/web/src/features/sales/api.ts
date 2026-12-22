import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  api,
  toApiError,
  type CurrentSaleOut,
  type SaleEventIn,
  type SaleEventOut,
  type SaleOfferIn,
  type SalePageOut,
} from "../../api/client";
import { withSession } from "../cart/api";
import { lastSales, rememberSales } from "./lastSales";

/** Festival sales (Nepal roadmap N9, ADR 0034). */

// Keep price and status changes independent of countdown visibility and reduced motion.
export function useSaleBoundary(dates: (string | null | undefined)[]) {
  const client = useQueryClient();
  const deadline = Math.min(...dates.filter((date): date is string => !!date).map(Date.parse));
  useEffect(() => {
    if (!Number.isFinite(deadline)) return;
    let timer: number;
    const check = () => {
      const delay = deadline - Date.now();
      if (delay > 0) {
        timer = window.setTimeout(check, Math.min(delay + 50, 2_000_000_000));
        return;
      }
      void client.invalidateQueries(
        {
          predicate: (q) =>
            ["sales", "product", "products", "deals", "cart"].includes(String(q.queryKey[0])) ||
            q.queryKey[1] === "sales",
          refetchType: "active",
        },
        { cancelRefetch: false },
      );
    };
    check();
    return () => window.clearTimeout(timer);
  }, [deadline, client]);
}

function boundary(e: SaleEventOut) {
  return e.status === "running" ? e.ends_at : e.status === "upcoming" ? e.starts_at : null;
}

/** Running and upcoming sales, each with `available_offers`: what a buyer can buy in it now.
 * `enabled` is false on staff screens, which never show a sale. */
export function useCurrentSales(enabled = true) {
  const result = useQuery<CurrentSaleOut[]>({
    enabled,
    queryKey: ["sales", "current"],
    queryFn: async () => {
      // This endpoint declares no error body, so there is no problem detail to convert.
      const { data, response } = await api.GET("/api/v1/sales/current");
      if (!data) throw toApiError(undefined, response.status);
      return data;
    },
    // The last visit's sales hold their place until today's arrive (./lastSales).
    placeholderData: lastSales,
    staleTime: 60 * 1000,
    refetchInterval: 60000,
  });
  useSaleBoundary(result.data?.map(boundary) ?? []);
  return result;
}

const isRunning = (sale: CurrentSaleOut) => sale.status === "running";

export function useRunningSale() {
  return useCurrentSales().data?.find(isRunning);
}

/** The sale whose festival dresses the shop: the first running one (DESIGN.md, Festival themes).
 * Staff screens wear none and never ask. `staff` is undefined until the user is known. */
export function useShopSale(staff: boolean | undefined) {
  const { data, isPlaceholderData } = useCurrentSales(staff === false);
  useEffect(() => {
    if (staff) rememberSales([]);
    else if (data && !isPlaceholderData) rememberSales(data);
  }, [staff, data, isPlaceholderData]);
  return staff ? undefined : data?.find(isRunning);
}

export function useSale(slug: string) {
  const result = useQuery<SalePageOut>({
    queryKey: ["sales", "page", slug],
    queryFn: async () => {
      const { data, error, response } = await api.GET("/api/v1/sales/{slug}", {
        params: { path: { slug } },
      });
      if (error || !data) throw toApiError(error, response.status);
      return data;
    },
    retry: false,
    refetchInterval: (q) => (q.state.data?.event.status === "ended" ? false : 60000),
  });
  useSaleBoundary(result.data ? [boundary(result.data.event)] : []);
  return result;
}

const sellerSalesKey = ["seller", "sales"] as const;

export function useSellerSales() {
  const result = useQuery({
    queryKey: sellerSalesKey,
    queryFn: () => withSession(() => api.GET("/api/v1/seller/sales")),
  });
  useSaleBoundary(result.data?.map((s) => boundary(s.event)) ?? []);
  return result;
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
  const result = useQuery({
    queryKey: adminSalesKey,
    queryFn: () => withSession(() => api.GET("/api/v1/admin/sales")),
  });
  useSaleBoundary(result.data?.map(boundary) ?? []);
  return result;
}

export function useSaveSale(eventId?: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: SaleEventIn) =>
      withSession(() =>
        eventId
          ? api.PATCH("/api/v1/admin/sales/{event_id}", {
              params: { path: { event_id: eventId } },
              body,
            })
          : api.POST("/api/v1/admin/sales", { body }),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adminSalesKey });
      void queryClient.invalidateQueries({ queryKey: ["sales"] });
      void queryClient.invalidateQueries({ queryKey: sellerSalesKey });
      void queryClient.invalidateQueries({ queryKey: ["product"] });
    },
  });
}

export function useSetTheme(eventId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (theme: SaleEventOut["theme"]) =>
      withSession(() =>
        api.PATCH("/api/v1/admin/sales/{event_id}/theme", {
          params: { path: { event_id: eventId } },
          body: { theme },
        }),
      ),
    onSuccess: () => {
      for (const queryKey of [adminSalesKey, sellerSalesKey, ["sales"]])
        void client.invalidateQueries({ queryKey });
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
      void queryClient.invalidateQueries({ queryKey: sellerSalesKey });
      void queryClient.invalidateQueries({ queryKey: ["product"] });
    },
  });
}

/** A sale's name in the reader's language. */
export function saleName(event: Pick<SaleEventOut, "name_en" | "name_ne">, language: string) {
  return language.startsWith("ne") && event.name_ne ? event.name_ne : event.name_en;
}
