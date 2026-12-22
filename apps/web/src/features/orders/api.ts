import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  api,
  type OrderDetail,
  type OrderStatus,
  type PaymentRedirect,
  type PaymentResult,
  type PlaceOrderRequest,
} from "../../api/client";
import { cartKey, withSession } from "../cart/api";

export const ordersKey = ["orders"] as const;

/** Orders that are still moving: paid or to be paid, on their way, or waiting for the code. */
export const ACTIVE_STATUSES: OrderStatus[] = [
  "PAYMENT_PENDING",
  "PAID_HELD",
  "COD_PENDING",
  "SHIPPED",
  "DELIVERED_AWAITING_OTP",
];

/** Keep the server order within each group, prioritising a rider at the door. */
export function orderPriority(status: OrderStatus) {
  return status === "DELIVERED_AWAITING_OTP" ? 0 : ACTIVE_STATUSES.includes(status) ? 1 : 2;
}

export function useOrders(enabled = true, q = "", status?: OrderStatus) {
  return useInfiniteQuery({
    enabled,
    queryKey: [...ordersKey, "list", q, status],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      withSession(() =>
        api.GET("/api/v1/orders", {
          params: { query: { cursor: pageParam, active_first: true, q: q || undefined, status } },
        }),
      ),
    getNextPageParam: (page) => page.next_cursor ?? undefined,
    // An unpaid order is cancelled after its deadline; don't keep offering to pay it.
    refetchInterval: (query) =>
      query.state.data?.pages.some((page) => page.items.some((o) => o.payment_due)) ? 60000 : false,
  });
}

export function useOrder(orderId: string) {
  return useQuery({
    queryKey: [...ordersKey, "detail", orderId],
    queryFn: () =>
      withSession(() =>
        api.GET("/api/v1/orders/{order_id}", { params: { path: { order_id: orderId } } }),
      ),
    // At the door and before paying, the order can change while the page is open.
    refetchInterval: (query) =>
      ["DELIVERED_AWAITING_OTP", "PAYMENT_PENDING"].includes(query.state.data?.status ?? "")
        ? 15000
        : false,
    retry: false,
  });
}

export function useCancelOrder(orderId: string) {
  const queryClient = useQueryClient();
  // One key per attempt to cancel this order: a double click or a retry cancels once.
  const key = `cancel-${orderId}`;
  return useMutation({
    mutationFn: (reason: string) =>
      withSession<OrderDetail>(() =>
        api.POST("/api/v1/orders/{order_id}/cancel", {
          params: { path: { order_id: orderId }, header: { "Idempotency-Key": key } },
          body: { reason: reason.trim() || null },
        }),
      ),
    onSuccess: (order) => {
      queryClient.setQueryData([...ordersKey, "detail", orderId], order);
      void queryClient.invalidateQueries({ queryKey: [...ordersKey, "list"] });
    },
  });
}

export function usePlaceOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: { body: PlaceOrderRequest; key: string }) =>
      withSession(() =>
        api.POST("/api/v1/checkout", {
          body: vars.body,
          params: { header: { "Idempotency-Key": vars.key } },
        }),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: cartKey });
      void queryClient.invalidateQueries({ queryKey: ordersKey });
    },
  });
}

/** Ask the API to check a returning payment with its gateway. Safe to repeat. */
export function useConfirmPayment(paymentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (params: Record<string, string>) =>
      withSession<PaymentResult>(() =>
        api.POST("/api/v1/payments/{payment_id}/confirm", {
          params: { path: { payment_id: paymentId } },
          body: { params },
        }),
      ),
    onSuccess: async () => {
      void queryClient.invalidateQueries({ queryKey: ordersKey });
      // Unpaid items go back in the cart: have the new cart ready before the result shows, and
      // drop a request that left before they were put back.
      await queryClient.cancelQueries({ queryKey: cartKey });
      await queryClient.invalidateQueries({ queryKey: cartKey });
    },
  });
}

/** Send the buyer to the gateway. eSewa expects a form POST; others a plain redirect. */
export function goToPayment(redirect: PaymentRedirect): void {
  const fields = Object.entries(redirect.form_fields ?? {});
  if (fields.length === 0) {
    window.location.assign(redirect.url);
    return;
  }
  const form = document.createElement("form");
  form.method = "POST";
  form.action = redirect.url;
  for (const [name, value] of fields) {
    const input = document.createElement("input");
    input.type = "hidden";
    input.name = name;
    input.value = value;
    form.append(input);
  }
  document.body.append(form);
  form.submit();
}

export type IssueKind = "return" | "problem";
export type IssueReason = "damaged" | "wrong_item" | "not_as_described" | "missing_items" | "other";

/** Return a delivered order, or report a problem with it (ADR 0022). */
export function useOpenIssue(orderId: string, kind: IssueKind) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { reason: IssueReason; details: string }) => {
      // A fresh key per attempt; the server treats a repeat of one key as the same request.
      const key = crypto.randomUUID();
      const path =
        kind === "return"
          ? "/api/v1/orders/{order_id}/return"
          : "/api/v1/orders/{order_id}/problem";
      return withSession<OrderDetail>(() =>
        api.POST(path, {
          params: { path: { order_id: orderId }, header: { "Idempotency-Key": key } },
          body,
        }),
      );
    },
    onSuccess: (order) => {
      queryClient.setQueryData([...ordersKey, "detail", orderId], order);
      void queryClient.invalidateQueries({ queryKey: [...ordersKey, "list"] });
    },
  });
}
