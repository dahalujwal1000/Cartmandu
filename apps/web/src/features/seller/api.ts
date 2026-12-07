import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from "../../api/client";
import { withSession } from "../cart/api";

export const sellerKey = ["seller"] as const;

export function useSellerOrders() {
  return useQuery({
    queryKey: [...sellerKey, "orders"],
    queryFn: () => withSession(() => api.GET("/api/v1/seller/orders")),
  });
}

export function useShipOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    // One key per click: a double click ships once; the server assigns the rider.
    mutationFn: (vars: { orderId: string; key: string }) =>
      withSession(() =>
        api.POST("/api/v1/seller/orders/{order_id}/ship", {
          params: { path: { order_id: vars.orderId }, header: { "Idempotency-Key": vars.key } },
        }),
      ),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: [...sellerKey, "orders"] }),
  });
}
