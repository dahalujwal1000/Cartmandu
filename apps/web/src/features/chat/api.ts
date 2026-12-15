import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from "../../api/client";
import { withSession } from "../cart/api";

export const threadsKey = ["chat", "threads"] as const;
const threadKey = (id: string) => ["chat", "thread", id] as const;

/** The caller's conversations. Refreshed every minute for the header's unread count. */
export function useThreads(enabled = true) {
  return useQuery({
    queryKey: threadsKey,
    enabled,
    refetchInterval: 60_000,
    queryFn: () => withSession(() => api.GET("/api/v1/chat/threads")),
  });
}

/** One conversation, polled while it is open (the server says how often; ADR 0036). */
export function useThread(id: string) {
  return useQuery({
    queryKey: threadKey(id),
    queryFn: () =>
      withSession(() =>
        api.GET("/api/v1/chat/threads/{thread_id}", { params: { path: { thread_id: id } } }),
      ),
    refetchInterval: (query) => (query.state.data?.poll_seconds ?? 15) * 1000,
    refetchIntervalInBackground: false,
  });
}

export type StartBody = { order_id: string } | { seller_id: string; product_slug?: string };

export function useStartThread() {
  return useMutation({
    mutationFn: (body: StartBody) => withSession(() => api.POST("/api/v1/chat/threads", { body })),
  });
}

export function useSendMessage(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: string) =>
      withSession(() =>
        api.POST("/api/v1/chat/threads/{thread_id}/messages", {
          params: { path: { thread_id: id } },
          body: { body },
        }),
      ),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: threadKey(id) }),
        queryClient.invalidateQueries({ queryKey: threadsKey }),
      ]),
  });
}

export function useReportMessage() {
  return useMutation({
    mutationFn: async (vars: { id: string; reason: string }) => {
      const run = async () => {
        const { error, response } = await api.POST("/api/v1/chat/messages/{message_id}/report", {
          params: { path: { message_id: vars.id } },
          body: { reason: vars.reason },
        });
        return { data: response.ok ? null : undefined, error, response };
      };
      await withSession(run);
    },
  });
}
