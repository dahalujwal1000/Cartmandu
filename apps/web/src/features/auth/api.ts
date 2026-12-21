import { type QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  api,
  CSRF_COOKIE,
  readCookie,
  toApiError,
  type GoogleSignInRequest,
  type LoginCodeVerify,
  type LoginRequest,
  type RegisterRequest,
  type User,
} from "../../api/client";
import { forgetSearches } from "../search/recentSearches";
import { forgetViewed } from "../recommendations/api";

export const currentUserKey = ["auth", "me"] as const;
// The cart and saved addresses belong to whoever is signed in: refetch them when that changes.
/** Everything cached for one person. Sign-in refetches it; sign-out drops it, so the next
 * person on this browser never sees the last one's picks, wishlist or notifications. */
const PER_USER_KEYS = [
  ["cart"],
  ["addresses"],
  ["orders"],
  ["chat"],
  ["reviews"],
  ["rider"],
  ["seller"],
  ["admin"],
  ["wishlist"],
  ["notifications"],
  ["account"],
  ["recommendations", "shopper"],
  ["ads"],
  ["auth", "2fa"],
] as const;

export function clearSession(client: QueryClient, refreshingCart = false) {
  client.setQueryData(currentUserKey, null);
  // Let the in-flight guest cart retry deliver its result to the mounted cart.
  PER_USER_KEYS.forEach((queryKey) => {
    if (!refreshingCart || queryKey[0] !== "cart") client.removeQueries({ queryKey });
  });
  forgetViewed();
  forgetSearches();
}

function startSession(client: QueryClient, user: User) {
  const previous = client.getQueryData<User | null>(currentUserKey);
  if (previous?.id !== user.id) forgetSearches();
  if (previous && previous.id !== user.id) forgetViewed();
  PER_USER_KEYS.forEach((queryKey) => client.removeQueries({ queryKey, type: "inactive" }));
  client.setQueryData(currentUserKey, user);
  PER_USER_KEYS.forEach((queryKey) => void client.resetQueries({ queryKey, type: "active" }));
}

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
      startSession(queryClient, user);
    },
  });
}

/** Text a sign-in code to a mobile number (ADR 0013). */
export function useRequestCode() {
  return useMutation({
    mutationFn: async (phone: string) => {
      const { data, error, response } = await api.POST("/api/v1/auth/otp/request", {
        body: { phone },
      });
      if (!data) throw toApiError(error, response.status);
      return data;
    },
  });
}

/** Sign in with the texted code; a new number also sends a name and becomes a buyer. */
export function useVerifyCode() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: LoginCodeVerify) => {
      const { data, error, response } = await api.POST("/api/v1/auth/otp/verify", { body });
      if (!data) throw toApiError(error, response.status);
      return data;
    },
    onSuccess: ({ user }) => {
      startSession(queryClient, user);
    },
  });
}

export function useForgotPassword() {
  return useMutation({
    mutationFn: async (email: string) => {
      const { error, response } = await api.POST("/api/v1/auth/password/forgot", {
        body: { email },
      });
      if (!response.ok) throw toApiError(error, response.status);
    },
  });
}

export function useResetPassword() {
  return useMutation({
    mutationFn: async (body: { token: string; password: string }) => {
      const { error, response } = await api.POST("/api/v1/auth/password/reset", { body });
      if (!response.ok) throw toApiError(error, response.status);
    },
  });
}

export function useGoogleConfig() {
  return useQuery({
    queryKey: ["auth", "google-config"],
    queryFn: async () => {
      const { data } = await api.GET("/api/v1/auth/google/config");
      return data ?? { client_id: null };
    },
    staleTime: Infinity,
    retry: false,
  });
}

/** Sign in or sign up with Google's ID token; the API creates the account the first time. */
export function useGoogleSignIn() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: GoogleSignInRequest) => {
      const { data, error, response } = await api.POST("/api/v1/auth/google", { body });
      if (!data) throw toApiError(error, response.status);
      return data;
    },
    onSuccess: ({ user }) => {
      startSession(queryClient, user);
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
      startSession(queryClient, user);
    },
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      await api.POST("/api/v1/auth/logout");
    },
    onSettled: () => clearSession(queryClient),
  });
}
