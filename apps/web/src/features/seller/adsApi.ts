import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, type SellerCampaignIn } from "../../api/client";
import { withSession } from "../cart/api";

/** Seller self-serve ads and analytics (Nepal roadmap N16, ADR 0037). */

const adsKey = ["seller", "ads"] as const;

export function useSellerAds() {
  return useQuery({
    queryKey: adsKey,
    queryFn: () => withSession(() => api.GET("/api/v1/seller/ads")),
  });
}

export function useCreateCampaign() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: SellerCampaignIn) =>
      withSession(() => api.POST("/api/v1/seller/ads", { body })),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: adsKey }),
  });
}

export function useToggleCampaign() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: "pause" | "resume" }) =>
      withSession(() =>
        api.POST("/api/v1/seller/ads/{campaign_id}/{action}", {
          params: { path: { campaign_id: id, action } },
        }),
      ),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: adsKey }),
  });
}

export function useSellerAnalytics(days: 7 | 30) {
  return useQuery({
    queryKey: ["seller", "analytics", days],
    queryFn: () =>
      withSession(() => api.GET("/api/v1/seller/analytics", { params: { query: { days } } })),
  });
}
