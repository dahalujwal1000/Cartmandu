import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import {
  api,
  toApiError,
  type MyReviewState,
  type ReviewChanges,
  type ReviewIn,
  type ReviewPage,
  type ReviewSort,
} from "../../api/client";

const PAGE = 10;

export const reviewsKey = (slug: string) => ["reviews", slug] as const;

export function useReviews(slug: string, sort: ReviewSort, rating: number | null) {
  return useInfiniteQuery<ReviewPage>({
    queryKey: [...reviewsKey(slug), "list", sort, rating],
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const { data, error, response } = await api.GET("/api/v1/products/{slug}/reviews", {
        params: {
          path: { slug },
          query: { sort, rating: rating ?? undefined, limit: PAGE, offset: pageParam as number },
        },
      });
      if (!data) throw toApiError(error, response.status);
      return data;
    },
    getNextPageParam: (last) => last.next_offset ?? undefined,
    // Changing the sort or star filter keeps the old list on screen until the new one arrives.
    placeholderData: keepPreviousData,
  });
}

/** Only for signed-in buyers: may they review, their own review, their helpful votes. */
export function useMyReview(slug: string, enabled: boolean) {
  return useQuery<MyReviewState>({
    queryKey: [...reviewsKey(slug), "mine"],
    enabled,
    queryFn: async () => {
      const { data, error, response } = await api.GET("/api/v1/products/{slug}/reviews/mine", {
        params: { path: { slug } },
      });
      if (!data) throw toApiError(error, response.status);
      return data;
    },
  });
}

function useRefresh(slug: string) {
  const queryClient = useQueryClient();
  // The stars and the fit at the top of the page come with the product.
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: reviewsKey(slug) }),
      queryClient.invalidateQueries({ queryKey: ["product", slug] }),
    ]);
}

export function useCreateReview(slug: string) {
  const refresh = useRefresh(slug);
  return useMutation({
    mutationFn: async (body: ReviewIn) => {
      const { data, error, response } = await api.POST("/api/v1/products/{slug}/reviews", {
        params: { path: { slug } },
        body,
      });
      if (!data) throw toApiError(error, response.status);
      return data;
    },
    onSuccess: refresh,
  });
}

export function useUpdateReview(slug: string) {
  const refresh = useRefresh(slug);
  return useMutation({
    mutationFn: async ({ id, changes }: { id: string; changes: ReviewChanges }) => {
      const { data, error, response } = await api.PATCH("/api/v1/reviews/{review_id}", {
        params: { path: { review_id: id } },
        body: changes,
      });
      if (!data) throw toApiError(error, response.status);
      return data;
    },
    onSuccess: refresh,
  });
}

export function useDeleteReview(slug: string) {
  const refresh = useRefresh(slug);
  return useMutation({
    mutationFn: async (id: string) => {
      const { error, response } = await api.DELETE("/api/v1/reviews/{review_id}", {
        params: { path: { review_id: id } },
      });
      if (!response.ok) throw toApiError(error, response.status);
    },
    onSuccess: refresh,
  });
}

export function useHelpful(slug: string) {
  const refresh = useRefresh(slug);
  return useMutation({
    mutationFn: async ({ id, voted }: { id: string; voted: boolean }) => {
      const options = { params: { path: { review_id: id } } };
      const { data, error, response } = voted
        ? await api.DELETE("/api/v1/reviews/{review_id}/helpful", options)
        : await api.PUT("/api/v1/reviews/{review_id}/helpful", options);
      if (!data) throw toApiError(error, response.status);
      return data;
    },
    onSuccess: refresh,
  });
}
