import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from "../../api/client";
import { currentUserKey } from "../auth/api";
import { withSession } from "../cart/api";

const notificationsKey = ["account", "notifications"] as const;

export function useUpdateProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { full_name?: string; phone?: string | null; clear_phone?: boolean }) =>
      withSession(() =>
        api.PATCH("/api/v1/auth/me", {
          body: {
            full_name: body.full_name,
            phone: body.phone ?? null,
            clear_phone: body.clear_phone ?? false,
          },
        }),
      ),
    onSuccess: (user) => {
      queryClient.setQueryData(currentUserKey, user);
      // The settings response includes has_phone, which controls the SMS checkbox.
      return queryClient.invalidateQueries({ queryKey: notificationsKey });
    },
  });
}

export function useChangePassword() {
  return useMutation({
    mutationFn: (body: { current_password: string; new_password: string }) =>
      withSession(() => api.POST("/api/v1/auth/password/change", { body })),
  });
}

export function useNotificationSettings() {
  return useQuery({
    queryKey: notificationsKey,
    queryFn: () => withSession(() => api.GET("/api/v1/auth/me/notifications")),
  });
}

export function useSaveNotificationSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      items: { kind: string; outside_app: boolean }[];
      sms_updates?: boolean;
    }) => withSession(() => api.PUT("/api/v1/auth/me/notifications", { body })),
    onSuccess: (data) => queryClient.setQueryData(notificationsKey, data),
  });
}

export const EXPORT_FILENAME = "cartmandu-my-data.json";

/** Fetch the export and hand it to the browser as a file. */
export function useExportData() {
  return useMutation({
    mutationFn: async () => {
      const data = await withSession(() => api.GET("/api/v1/auth/me/export"));
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = EXPORT_FILENAME;
      link.click();
      URL.revokeObjectURL(url);
    },
  });
}

export function useDeleteAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { password: string | null; confirm: string }) =>
      withSession(() => api.POST("/api/v1/auth/me/delete", { body })),
    onSuccess: () => {
      queryClient.setQueryData(currentUserKey, null);
      queryClient.clear();
    },
  });
}
