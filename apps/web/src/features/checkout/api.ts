import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";

import {
  api,
  type Address,
  type AddressInput,
  type CheckoutQuote,
  type DeliveryEstimate,
  type SaveAddressRequest,
  toApiError,
} from "../../api/client";
import { withSession } from "../cart/api";

export function useLocations() {
  return useQuery({
    queryKey: ["locations"],
    staleTime: Infinity, // provinces and districts do not change while the app is open
    queryFn: async () => {
      const { data, error, response } = await api.GET("/api/v1/locations");
      if (!data) throw toApiError(error, response.status);
      return data;
    },
  });
}

const DISTRICT_KEY = "cartmandu.deliveryDistrict";

/** The district the shopper wants estimates for, remembered on this device. */
export function useDeliveryDistrict(): [string, (district: string) => void] {
  const [district, setState] = useState(() => {
    try {
      return window.localStorage.getItem(DISTRICT_KEY) ?? "";
    } catch {
      return "";
    }
  });
  const setDistrict = useCallback((value: string) => {
    setState(value);
    try {
      if (value) window.localStorage.setItem(DISTRICT_KEY, value);
      else window.localStorage.removeItem(DISTRICT_KEY);
    } catch {
      // Private mode or storage disabled: the choice just is not remembered.
    }
  }, []);
  return [district, setDistrict];
}

/** The server takes this many offers at once. */
const MAX_OFFERS = 100;

export function deliveryEstimates(district: string, every: string[]) {
  const offerIds = every.slice(0, MAX_OFFERS);
  return queryOptions({
    queryKey: ["delivery-estimate", district, offerIds],
    enabled: Boolean(district) && offerIds.length > 0,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<Map<string, DeliveryEstimate>> => {
      const { data, error, response } = await api.GET("/api/v1/delivery/estimate", {
        params: { query: { district, offer_id: offerIds } },
      });
      if (!data) throw toApiError(error, response.status);
      return new Map(data.estimates.map((e) => [e.offer_id, e]));
    },
  });
}

export function useDeliveryEstimates(district: string, every: string[]) {
  return useQuery({
    ...deliveryEstimates(district, every),
    // Fewer or more offers, same district: what is known stays while it asks for the new list.
    placeholderData: (known, before) => (before?.queryKey[1] === district ? known : undefined),
  });
}

export const addressesKey = ["addresses"] as const;

export function useAddresses(enabled: boolean) {
  return useQuery({
    queryKey: addressesKey,
    enabled,
    queryFn: () => withSession(() => api.GET("/api/v1/addresses")),
  });
}

export function useSaveAddress() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: { id?: string; body: SaveAddressRequest }) =>
      withSession(() =>
        vars.id
          ? api.PUT("/api/v1/addresses/{address_id}", {
              params: { path: { address_id: vars.id } },
              body: vars.body,
            })
          : api.POST("/api/v1/addresses", { body: vars.body }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: addressesKey }),
  });
}

export function useDeleteAddress() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const run = async () => {
        const { error, response } = await api.DELETE("/api/v1/addresses/{address_id}", {
          params: { path: { address_id: id } },
        });
        // 204 has no body; report success with `null` so withSession sees data.
        return { data: response.ok ? null : undefined, error, response };
      };
      await withSession(run);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: addressesKey }),
  });
}

export function useQuote() {
  return useMutation({
    mutationFn: (
      body: ({ address_id: string } | { address: AddressInput }) & {
        coupon_code?: string;
        pickup_point_id?: string;
      },
    ) => withSession<CheckoutQuote>(() => api.POST("/api/v1/checkout/quote", { body })),
  });
}

export type { Address };
