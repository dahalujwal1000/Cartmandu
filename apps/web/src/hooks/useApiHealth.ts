import { useQuery } from "@tanstack/react-query";

import { api, type HealthResponse } from "../api/client";

export function useApiHealth() {
  return useQuery<HealthResponse>({
    queryKey: ["health"],
    queryFn: async () => {
      const { data, error } = await api.GET("/api/v1/health");
      if (error || !data) {
        throw new Error("API health check failed");
      }
      return data;
    },
    retry: false,
  });
}
