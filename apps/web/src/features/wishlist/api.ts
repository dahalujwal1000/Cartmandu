import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from "../../api/client";
import { useCurrentUser } from "../auth/api";
import { withSession } from "../cart/api";

export const wishlistKey = ["wishlist"] as const;

/** Signed-in buyers only (guest checkout accounts and other roles have no wishlist). */
export function useCanSave() {
  const me = useCurrentUser();
  const user = me.data;
  return { signedIn: !!user && !user.is_guest, canSave: user?.role === "buyer" && !user.is_guest };
}

export function useWishlist() {
  const { canSave } = useCanSave();
  return useQuery({
    queryKey: wishlistKey,
    queryFn: () => withSession(() => api.GET("/api/v1/wishlist")),
    enabled: canSave,
    staleTime: 60_000,
  });
}

export function useToggleSaved() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ slug, saved }: { slug: string; saved: boolean }) =>
      withSession(() =>
        saved
          ? api.DELETE("/api/v1/wishlist/{slug}", { params: { path: { slug } } })
          : api.PUT("/api/v1/wishlist/{slug}", { params: { path: { slug } } }),
      ),
    onSuccess: async (data) => {
      // Right after signing in the list is still being fetched, without this change in it.
      await queryClient.cancelQueries({ queryKey: wishlistKey });
      queryClient.setQueryData(wishlistKey, data);
    },
  });
}

export function useStockAlert() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ slug, wanted }: { slug: string; wanted: boolean }) =>
      withSession(() =>
        api.PATCH("/api/v1/wishlist/{slug}", {
          params: { path: { slug } },
          body: { wants_stock_alert: wanted },
        }),
      ),
    onSuccess: (data) => queryClient.setQueryData(wishlistKey, data),
  });
}
