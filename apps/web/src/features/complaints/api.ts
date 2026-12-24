import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, ApiError, type ComplaintIn } from "../../api/client";
import { withSession } from "../cart/api";
import { cartErrorKey } from "../cart/errors";

const complaintsKey = ["complaints"] as const;

export const TOPICS: ComplaintIn["topic"][] = ["shop", "delivery", "payment", "account", "other"];
export const MIN_WORDS = 10;
export const MAX_WORDS = 2000;

export function useMyComplaints(enabled: boolean) {
  return useQuery({
    queryKey: complaintsKey,
    enabled,
    queryFn: () => withSession(() => api.GET("/api/v1/complaints")),
  });
}

export function useComplain() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: ComplaintIn) => withSession(() => api.POST("/api/v1/complaints", { body })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: complaintsKey }),
  });
}

export function useFindComplaint() {
  return useMutation({
    mutationFn: (body: { number: string; contact: string }) =>
      withSession(() => api.POST("/api/v1/complaints/lookup", { body })),
  });
}

const CODES: Record<string, string> = {
  contact_needed: "complaints.contactMissing",
  complaint_not_found: "complaints.notFound",
};

export function complaintErrorKey(error: unknown): string {
  const known = error instanceof ApiError ? CODES[error.problem.code] : undefined;
  return known ?? cartErrorKey(error);
}
