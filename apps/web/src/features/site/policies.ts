import { useQuery } from "@tanstack/react-query";

import { api, toApiError } from "../../api/client";

/** The figures the pages quote, from the API's settings (M5). */
export function usePolicies() {
  return useQuery({
    queryKey: ["site", "policies"],
    queryFn: async () => {
      const { data, response } = await api.GET("/api/v1/site/policies");
      if (!data) throw toApiError(undefined, response.status);
      return data;
    },
    staleTime: 60 * 60 * 1000,
  });
}

export type Policies = NonNullable<ReturnType<typeof usePolicies>["data"]>;
