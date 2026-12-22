import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  api,
  type AuditEntity,
  type CouponChanges,
  type CouponIn,
  type SellerDecision,
  type VerificationStatus,
} from "../../api/client";
import { withSession } from "../cart/api";

export const adminKey = ["admin"] as const;
const overviewKey = [...adminKey, "overview"] as const;

export function useAdminOverview() {
  return useQuery({
    queryKey: overviewKey,
    queryFn: () => withSession(() => api.GET("/api/v1/admin/overview")),
  });
}

export function useSellers(status: VerificationStatus, q: string) {
  return useInfiniteQuery({
    queryKey: [...adminKey, "sellers", status, q],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      withSession(() =>
        api.GET("/api/v1/admin/sellers", {
          params: { query: { status, q: q || undefined, offset: pageParam } },
        }),
      ),
    getNextPageParam: (last) => last.next_offset ?? undefined,
  });
}

/** A decision changes the queues, the counts and the audit log: refresh everything admin. */
function useRefreshAdmin() {
  const queryClient = useQueryClient();
  return () => void queryClient.invalidateQueries({ queryKey: adminKey });
}

export function useDecideSeller() {
  const refresh = useRefreshAdmin();
  return useMutation({
    mutationFn: (vars: { sellerId: string; body: SellerDecision }) =>
      withSession(() =>
        api.POST("/api/v1/admin/sellers/{seller_id}/verification", {
          params: { path: { seller_id: vars.sellerId } },
          body: vars.body,
        }),
      ),
    onSuccess: refresh,
  });
}

/** Every order, for looking one up by number, shop, product or delivery phone. */
export function useAdminOrders(q: string) {
  return useInfiniteQuery({
    queryKey: [...adminKey, "orders", q],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      withSession(() =>
        api.GET("/api/v1/admin/orders", {
          params: { query: { q: q || undefined, offset: pageParam } },
        }),
      ),
    getNextPageParam: (last) => last.next_offset ?? undefined,
  });
}

export function useDisputes() {
  return useInfiniteQuery({
    queryKey: [...adminKey, "disputes"],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      withSession(() =>
        api.GET("/api/v1/admin/disputes", { params: { query: { offset: pageParam } } }),
      ),
    getNextPageParam: (last) => last.next_offset ?? undefined,
  });
}

/** One key per decision form: a retry after a dropped connection acts once. */
export function useResolveDispute() {
  const refresh = useRefreshAdmin();
  return useMutation({
    mutationFn: (vars: {
      orderId: string;
      key: string;
      outcome: "refund" | "release";
      reason: string;
      cashCollected: boolean;
    }) =>
      withSession(() =>
        api.POST("/api/v1/admin/disputes/{order_id}/resolve", {
          params: { path: { order_id: vars.orderId }, header: { "Idempotency-Key": vars.key } },
          body: { outcome: vars.outcome, reason: vars.reason, cash_collected: vars.cashCollected },
        }),
      ),
    onSuccess: refresh,
  });
}

export function useFlaggedOrders() {
  return useInfiniteQuery({
    queryKey: [...adminKey, "flagged"],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      withSession(() =>
        api.GET("/api/v1/admin/flagged-orders", { params: { query: { offset: pageParam } } }),
      ),
    getNextPageParam: (last) => last.next_offset ?? undefined,
  });
}

export function useCloseFailedDelivery() {
  const refresh = useRefreshAdmin();
  return useMutation({
    mutationFn: (vars: { orderId: string; key: string; reason: string }) =>
      withSession(() =>
        api.POST("/api/v1/admin/flagged-orders/{order_id}/close", {
          params: { path: { order_id: vars.orderId }, header: { "Idempotency-Key": vars.key } },
          body: { reason: vars.reason },
        }),
      ),
    onSuccess: refresh,
  });
}

export function useHeldReviews() {
  return useInfiniteQuery({
    queryKey: [...adminKey, "reviews"],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      withSession(() =>
        api.GET("/api/v1/admin/reviews", { params: { query: { offset: pageParam } } }),
      ),
    getNextPageParam: (last) => last.next_offset ?? undefined,
  });
}

export function useDecideReview() {
  const refresh = useRefreshAdmin();
  return useMutation({
    mutationFn: (vars: { id: string; decision: "publish" | "remove"; reason: string }) =>
      withSession(() =>
        api.POST("/api/v1/admin/reviews/{review_id}/decision", {
          params: { path: { review_id: vars.id } },
          body: { decision: vars.decision, reason: vars.reason || null },
        }),
      ),
    onSuccess: refresh,
  });
}

export function useModels() {
  return useQuery({
    queryKey: [...adminKey, "models"],
    queryFn: () => withSession(() => api.GET("/api/v1/admin/models")),
  });
}

export function useAuditLog(entity: AuditEntity | null) {
  return useInfiniteQuery({
    queryKey: [...adminKey, "audit", entity],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      withSession(() =>
        api.GET("/api/v1/admin/audit-log", {
          params: { query: { entity_type: entity ?? undefined, offset: pageParam } },
        }),
      ),
    getNextPageParam: (last) => last.next_offset ?? undefined,
  });
}

export function useCoupons() {
  return useInfiniteQuery({
    queryKey: [...adminKey, "coupons"],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      withSession(() =>
        api.GET("/api/v1/admin/coupons", { params: { query: { offset: pageParam } } }),
      ),
    getNextPageParam: (last) => last.next_offset ?? undefined,
  });
}

export function useCreateCoupon() {
  const refresh = useRefreshAdmin();
  return useMutation({
    mutationFn: (body: CouponIn) => withSession(() => api.POST("/api/v1/admin/coupons", { body })),
    onSuccess: refresh,
  });
}

export function useUpdateCoupon() {
  const refresh = useRefreshAdmin();
  return useMutation({
    mutationFn: (vars: { id: string; body: CouponChanges }) =>
      withSession(() =>
        api.PATCH("/api/v1/admin/coupons/{coupon_id}", {
          params: { path: { coupon_id: vars.id } },
          body: vars.body,
        }),
      ),
    onSuccess: refresh,
  });
}

export function useAdminReturns() {
  return useInfiniteQuery({
    queryKey: [...adminKey, "returns"],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      withSession(() =>
        api.GET("/api/v1/admin/returns", { params: { query: { offset: pageParam } } }),
      ),
    getNextPageParam: (last) => last.next_offset ?? undefined,
  });
}

/** A return the seller has not decided: refund or reject (ADR 0022). One key per form. */
export function useDecideReturnAsAdmin() {
  const refresh = useRefreshAdmin();
  return useMutation({
    mutationFn: (vars: {
      orderId: string;
      key: string;
      outcome: "refund" | "reject";
      reason: string | null;
    }) =>
      withSession(() =>
        api.POST("/api/v1/admin/returns/{order_id}/decide", {
          params: { path: { order_id: vars.orderId }, header: { "Idempotency-Key": vars.key } },
          body: { outcome: vars.outcome, reason: vars.reason },
        }),
      ),
    onSuccess: refresh,
  });
}

export function useAdminUsers(q: string, role: string) {
  return useInfiniteQuery({
    queryKey: [...adminKey, "users", q, role],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      withSession(() =>
        api.GET("/api/v1/admin/users", {
          params: {
            query: {
              offset: pageParam,
              q: q || undefined,
              role: (role || undefined) as "buyer" | "seller" | "rider" | "admin" | undefined,
            },
          },
        }),
      ),
    getNextPageParam: (last) => last.next_offset ?? undefined,
  });
}

/** Deactivate or reactivate an account; a reason is required and audited (M10a). */
export function useSetUserActive() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, active, reason }: { id: string; active: boolean; reason: string }) =>
      withSession(() =>
        active
          ? api.POST("/api/v1/admin/users/{user_id}/reactivate", {
              params: { path: { user_id: id } },
              body: { reason },
            })
          : api.POST("/api/v1/admin/users/{user_id}/deactivate", {
              params: { path: { user_id: id } },
              body: { reason },
            }),
      ),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: [...adminKey, "users"] }),
  });
}
