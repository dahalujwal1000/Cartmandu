import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, toApiError } from "../../api/client";
import { withSession } from "../cart/api";

const key = (slug: string) => ["questions", slug] as const;

export function useQuestions(slug: string) {
  return useInfiniteQuery({
    queryKey: key(slug),
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const { data, error, response } = await api.GET("/api/v1/products/{slug}/questions", {
        params: { path: { slug }, query: { offset: pageParam } },
      });
      if (error || !data) throw toApiError(error, response.status);
      return data;
    },
    getNextPageParam: (last) => last.next_offset ?? undefined,
  });
}

export function useAsk(slug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: string) =>
      withSession(() =>
        api.POST("/api/v1/products/{slug}/questions", {
          params: { path: { slug } },
          body: { body },
        }),
      ),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: key(slug) }),
  });
}

/** Sellers of the product and admins; `slug` refreshes the product's list afterwards. */
export function useAnswer(slug?: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ questionId, body }: { questionId: string; body: string }) =>
      withSession(() =>
        api.POST("/api/v1/questions/{question_id}/answers", {
          params: { path: { question_id: questionId } },
          body: { body },
        }),
      ),
    onSuccess: () => {
      if (slug) void queryClient.invalidateQueries({ queryKey: key(slug) });
      void queryClient.invalidateQueries({ queryKey: ["seller", "questions"] });
      void queryClient.invalidateQueries({ queryKey: ["seller", "dashboard"] }); // the menu count
    },
  });
}

export function useHide(slug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      kind,
      id,
      reason,
    }: {
      kind: "question" | "answer";
      id: string;
      reason: string;
    }) =>
      withSession(() =>
        kind === "question"
          ? api.POST("/api/v1/admin/questions/{question_id}/hide", {
              params: { path: { question_id: id } },
              body: { reason },
            })
          : api.POST("/api/v1/admin/answers/{answer_id}/hide", {
              params: { path: { answer_id: id } },
              body: { reason },
            }),
      ),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: key(slug) }),
  });
}

export function useSellerQuestions() {
  return useQuery({
    queryKey: ["seller", "questions"],
    queryFn: () => withSession(() => api.GET("/api/v1/seller/questions")),
  });
}
