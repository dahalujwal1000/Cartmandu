import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  api,
  CSRF_COOKIE,
  readCookie,
  toApiError,
  type LoginRequest,
  type RegisterRequest,
  type User,
} from "../../api/client";

export const currentUserKey = ["auth", "me"] as const;
// The cart and saved addresses belong to whoever is signed in: refetch them when that changes.
const PER_USER_KEYS = [["cart"], ["addresses"], ["orders"], ["rider"], ["seller"]] as const;

/** The signed-in user, or null. Silently refreshes an expired access token once. */
async function fetchCurrentUser(): Promise<User | null> {
  // All session cookies are set together and the CSRF cookie lives as long as the refresh
  // token, so without it there is no session to check (saves two 401s per anonymous visit).
  if (!readCookie(CSRF_COOKIE)) return null;

  const me = await api.GET("/api/v1/auth/me");
  if (me.data) return me.data;
  if (me.response.status !== 401) throw toApiError(me.error, me.response.status);

  const refreshed = await api.POST("/api/v1/auth/refresh");
  return refreshed.data ?? null;
}

export function useCurrentUser() {
  return useQuery({
    queryKey: currentUserKey,
    queryFn: fetchCurrentUser,
    staleTime: 5 * 60_000,
    retry: false,
  });
}

export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: LoginRequest) => {
      const { data, error, response } = await api.POST("/api/v1/auth/login", { body });
      if (!data) throw toApiError(error, response.status);
      return data;
    },
    onSuccess: (user) => {
      queryClient.setQueryData(currentUserKey, user);
      PER_USER_KEYS.forEach((queryKey) => void queryClient.invalidateQueries({ queryKey }));
    },
  });
}

export function useRegister() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: RegisterRequest) => {
      const { data, error, response } = await api.POST("/api/v1/auth/register", { body });
      if (!data) throw toApiError(error, response.status);
      return data;
    },
    onSuccess: (user) => {
      queryClient.setQueryData(currentUserKey, user);
      PER_USER_KEYS.forEach((queryKey) => void queryClient.invalidateQueries({ queryKey }));
    },
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      await api.POST("/api/v1/auth/logout");
    },
    onSettled: () => {
      queryClient.setQueryData(currentUserKey, null);
      PER_USER_KEYS.forEach((queryKey) => queryClient.removeQueries({ queryKey }));
    },
  });
}
