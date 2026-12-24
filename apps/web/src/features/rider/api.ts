import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, type DoorProblem, type FailureReason, type RiderTask } from "../../api/client";
import { withSession } from "../cart/api";

export const riderKey = ["rider"] as const;

export function useRiderTasks() {
  return useQuery({
    queryKey: [...riderKey, "tasks"],
    queryFn: () => withSession(() => api.GET("/api/v1/rider/tasks")),
    refetchInterval: 30_000, // new parcels appear without a reload
  });
}

const AT_THE_DOOR_MS = 5_000;

export function useRiderTask(taskId: string) {
  return useQuery({
    queryKey: [...riderKey, "task", taskId],
    queryFn: () =>
      withSession(() =>
        api.GET("/api/v1/rider/tasks/{task_id}", { params: { path: { task_id: taskId } } }),
      ),
    // The buyer may say on their page that something is wrong with the parcel (ADR 0044).
    refetchInterval: (query) => query.state.data?.status === "arrived" && AT_THE_DOOR_MS,
    retry: false,
  });
}

/** Every rider action returns the task as it now is; store it and refresh the list. */
function useTaskAction<V>(taskId: string, run: (vars: V) => Promise<RiderTask>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: (task) => {
      if (task.status === "delivered")
        void queryClient.invalidateQueries({ queryKey: [...riderKey, "cash"] });
      queryClient.setQueryData([...riderKey, "task", taskId], task);
      void queryClient.invalidateQueries({ queryKey: [...riderKey, "tasks"] });
    },
    // A wrong code changes the attempts left even though the request failed.
    onError: () => void queryClient.invalidateQueries({ queryKey: [...riderKey, "task", taskId] }),
  });
}

const path = (taskId: string) => ({ params: { path: { task_id: taskId } } });

export function useArrived(taskId: string) {
  return useTaskAction(taskId, () =>
    withSession(() => api.POST("/api/v1/rider/tasks/{task_id}/arrived", path(taskId))),
  );
}

export function useResendCode(taskId: string) {
  return useTaskAction(taskId, () =>
    withSession(() => api.POST("/api/v1/rider/tasks/{task_id}/resend-otp", path(taskId))),
  );
}

export function useVerifyCode(taskId: string) {
  return useTaskAction(taskId, (vars: { code: string; cash_collected: boolean }) =>
    withSession(() =>
      api.POST("/api/v1/rider/tasks/{task_id}/verify-otp", { ...path(taskId), body: vars }),
    ),
  );
}

type Failure = { reason: FailureReason; note?: string; problem?: DoorProblem };

export function useReportFailed(taskId: string) {
  return useTaskAction(taskId, ({ reason, note, problem }: Failure) =>
    withSession(() =>
      api.POST("/api/v1/rider/tasks/{task_id}/failed", {
        ...path(taskId),
        body: { reason, note: note?.trim() || null, ...(problem && { problem }) },
      }),
    ),
  );
}

/** The cash this rider carries (Nepal roadmap N6). */
export function useRiderCash() {
  return useQuery({
    queryKey: [...riderKey, "cash"],
    queryFn: () => withSession(() => api.GET("/api/v1/rider/cash")),
    refetchInterval: 60_000,
    retry: false,
  });
}
