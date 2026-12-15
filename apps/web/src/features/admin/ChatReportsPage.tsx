import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { api, type ChatReport } from "../../api/client";
import { formatDateTime } from "../../lib/dates";
import { withSession } from "../cart/api";
import { cartErrorKey } from "../cart/errors";

const reportsKey = ["admin", "chat-reports"] as const;

/** Reported chat messages (Nepal roadmap N14): keep or remove each one. Audited. */
export function ChatReportsPage() {
  const { t } = useTranslation();
  const reports = useQuery({
    queryKey: reportsKey,
    queryFn: () => withSession(() => api.GET("/api/v1/admin/chat-reports")),
  });

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-[1.85rem] leading-tight font-bold sm:text-4xl">
          {t("admin.chat.title")}
        </h1>
        <p className="max-w-[65ch] text-pretty text-stone-700">{t("admin.chat.intro")}</p>
      </div>
      {reports.isPending ? (
        <div aria-busy="true" className="h-40 animate-pulse rounded-xl bg-stone-200">
          <p className="sr-only">{t("common.loading")}</p>
        </div>
      ) : reports.isError ? (
        <p role="alert" className="text-red-700">
          {t(cartErrorKey(reports.error))}
        </p>
      ) : reports.data.length === 0 ? (
        <p className="surface p-6 text-stone-600">{t("admin.chat.empty")}</p>
      ) : (
        <div className="space-y-4">
          {reports.data.map((r) => (
            <Card key={r.message_id} report={r} />
          ))}
        </div>
      )}
    </div>
  );
}

function Card({ report }: { report: ChatReport }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const queryClient = useQueryClient();
  const [reason, setReason] = useState("");
  const headingId = useId();
  const reasonId = useId();
  const decide = useMutation({
    mutationFn: async (decision: "keep" | "remove") => {
      const run = async () => {
        const { error, response } = await api.POST("/api/v1/admin/chat-reports/{message_id}", {
          params: { path: { message_id: report.message_id } },
          body: { decision, reason: reason.trim() || null },
        });
        return { data: response.ok ? null : undefined, error, response };
      };
      await withSession(run);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: reportsKey }),
  });

  return (
    <article aria-labelledby={headingId} className="surface space-y-3 p-4 sm:p-5">
      <h2 id={headingId} className="text-lg font-semibold">
        {t("admin.chat.between", { buyer: report.buyer_name, shop: report.shop_name })}
      </h2>
      <p className="text-sm text-stone-600">
        {t("admin.chat.reportedAt", { date: formatDateTime(report.reported_at, lang) })} ·{" "}
        {t(`admin.chat.from.${report.sender_role}`, { name: report.sender_name })}
      </p>
      {report.context.length > 0 && (
        <ol className="space-y-1 border-l-2 border-stone-200 pl-3 text-sm text-stone-600">
          {report.context.map((m) => (
            <li key={m.id}>
              <span className="font-medium">{t(`admin.chat.role.${m.sender_role}`)}:</span>{" "}
              {m.removed ? t("chat.removed") : m.body}
            </li>
          ))}
        </ol>
      )}
      <blockquote className="rounded-lg bg-red-50 px-3.5 py-2.5 whitespace-pre-wrap text-red-900">
        {report.body}
      </blockquote>
      <p className="text-sm">
        <span className="font-medium">{t("admin.chat.reason")}</span> {report.reason}
      </p>
      <div className="space-y-1">
        <label htmlFor={reasonId} className="block text-sm font-medium">
          {t("admin.chat.auditReason")}
        </label>
        <input
          id={reasonId}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={300}
          className="field w-full"
        />
      </div>
      {decide.error && (
        <p role="alert" className="text-sm text-red-700">
          {t(cartErrorKey(decide.error))}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={decide.isPending}
          onClick={() => decide.mutate("remove")}
          className="btn-primary"
        >
          {t("admin.chat.remove")}
        </button>
        <button
          type="button"
          disabled={decide.isPending}
          onClick={() => decide.mutate("keep")}
          className="btn-secondary"
        >
          {t("admin.chat.keep")}
        </button>
      </div>
    </article>
  );
}
