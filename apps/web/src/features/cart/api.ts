import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, type Cart, toApiError } from "../../api/client";
import { currentUserKey } from "../auth/api";

export const cartKey = ["cart"] as const;

export const EMPTY_CART: Cart = {
  groups: [],
  item_count: 0,
  subtotal_paisa: 0,
  delivery_fee_paisa: 0,
  total_paisa: 0,
  can_checkout: false,
};

interface Result<T> {
  data?: T;
  error?: unknown;
  response: Response;
}

/**
 * Run a cart or checkout request. A 401 means an expired access token: refresh once and retry.
 * If the refresh fails too, the session is over: clear its cookies and carry on as a guest,
 * instead of leaving the shopper stuck on an error.
 */
export async function withSession<T>(
  request: () => Promise<Result<T>>,
  onSignedOut?: () => void,
): Promise<T> {
  let result = await request();
  if (result.response.status === 401) {
    const refreshed = await api.POST("/api/v1/auth/refresh");
    if (!refreshed.data) {
      await api.POST("/api/v1/auth/logout");
      onSignedOut?.();
    }
    result = await request();
  }
  if (result.data === undefined) throw toApiError(result.error, result.response.status);
  return result.data;
}

export function useCart() {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: cartKey,
    queryFn: () =>
      withSession(
        () => api.GET("/api/v1/cart"),
        () => queryClient.setQueryData(currentUserKey, null),
      ),
    staleTime: 30_000,
  });
}

function useCartMutation<V>(request: (vars: V) => Promise<Result<Cart>>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: V) =>
      withSession(
        () => request(vars),
        () => queryClient.setQueryData(currentUserKey, null),
      ),
    onSuccess: (cart) => queryClient.setQueryData(cartKey, cart),
  });
}

export function useAddToCart() {
  return useCartMutation((vars: { offerId: string; quantity?: number }) =>
    api.POST("/api/v1/cart/items", {
      body: { offer_id: vars.offerId, quantity: vars.quantity ?? 1 },
    }),
  );
}

export function useUpdateCartItem() {
  return useCartMutation((vars: { itemId: string; quantity: number }) =>
    api.PATCH("/api/v1/cart/items/{item_id}", {
      params: { path: { item_id: vars.itemId } },
      body: { quantity: vars.quantity },
    }),
  );
}

export function useRemoveCartItem() {
  return useCartMutation((itemId: string) =>
    api.DELETE("/api/v1/cart/items/{item_id}", { params: { path: { item_id: itemId } } }),
  );
}
