import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from "../../api/client";
import { withSession } from "../cart/api";

const key = ["notifications"] as const;

/** Unread count for the header bell: checked every minute and when the tab regains focus. */
export function useUnreadCount(enabled: boolean) {
  return useQuery({
    queryKey: [...key, "unread"],
    queryFn: () => withSession(() => api.GET("/api/v1/notifications/unread")),
    enabled,
    refetchInterval: 60_000,
  });
}

export function useNotifications() {
  return useInfiniteQuery({
    queryKey: [...key, "list"],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      withSession(() =>
        api.GET("/api/v1/notifications", { params: { query: { offset: pageParam } } }),
      ),
    getNextPageParam: (last) => last.next_offset ?? undefined,
  });
}

export function useMarkRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string | null) =>
      withSession(() =>
        id
          ? api.POST("/api/v1/notifications/{notification_id}/read", {
              params: { path: { notification_id: id } },
            })
          : api.POST("/api/v1/notifications/read"),
      ),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: key }),
  });
}
