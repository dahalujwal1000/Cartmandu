import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { api, type AdminComplaint } from "../../api/client";
import { LastDay } from "../../components/LastDay";
import { EmptyState, PageHeader, SkeletonRows } from "../../components/Panel";
import { Segmented } from "../../components/Segmented";
import { formatDateTime, formatDay } from "../../lib/dates";
import { withSession } from "../cart/api";
import { MAX_WORDS, MIN_WORDS } from "../complaints/api";
import { adminKey } from "./api";
import { adminErrorKey } from "./errors";

type View = "waiting" | "answered";

/** Complaints (ADR 0047): the one whose last day comes first is on top. Each gets one answer. */
export function ComplaintsPage() {
  const { t } = useTranslation();
  const [view, setView] = useState<View>("waiting");
  const list = useInfiniteQuery({
    queryKey: [...adminKey, "complaints", view],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      withSession(() =>
        api.GET("/api/v1/admin/complaints", {
          params: { query: { answered: view === "answered", offset: pageParam } },
        }),
      ),
    getNextPageParam: (last) => last.next_offset ?? undefined,
  });
  const items = list.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <div className="space-y-6">
      <PageHeader title={t("admin.complaints.title")} lead={t("admin.complaints.intro")} />
      <Segmented
        name="complaints-view"
        legend={t("admin.complaints.title")}
        value={view}
        onChange={setView}
        options={[
          { value: "waiting", label: t("admin.complaints.waiting") },
          { value: "answered", label: t("admin.complaints.answered") },
        ]}
      />
      {list.isPending ? (
        <SkeletonRows label={t("common.loading")} />
      ) : list.isError ? (
        <p role="alert" className="text-red-700">
          {t(adminErrorKey(list.error))}
        </p>
      ) : items.length === 0 ? (
        <EmptyState title={t(`admin.complaints.none.${view}`)} />
      ) : (
        <div className="space-y-4">
          {items.map((item) => (
            <Card key={item.id} complaint={item} />
          ))}
        </div>
      )}
      {list.hasNextPage && (
        <button
          type="button"
          disabled={list.isFetchingNextPage}
          onClick={() => void list.fetchNextPage()}
          className="btn-secondary"
        >
          {t("admin.showMore")}
        </button>
      )}
    </div>
  );
}

function Card({ complaint }: { complaint: AdminComplaint }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const id = useId();
  const date = formatDay(complaint.answer_by, lang);
  return (
    <article aria-labelledby={id} className="surface space-y-3 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 id={id} className="panel-title">
          {complaint.number}
        </h2>
        {!complaint.answered_at && (
          <LastDay urgent={complaint.late}>
            {t(complaint.late ? "admin.complaints.late" : "admin.complaints.answerBy", { date })}
          </LastDay>
        )}
      </div>
      <p className="text-sm wrap-anywhere text-stone-600">
        {t(`complaints.topics.${complaint.topic}`)}
        {complaint.order_number && (
          <>
            {" · "}
            <Link
              to={`/admin/orders?q=${encodeURIComponent(complaint.order_number)}`}
              className="font-medium text-brand-700 underline"
            >
              {complaint.order_number}
            </Link>
          </>
        )}
        {" · "}
        {complaint.name ?? t("admin.complaints.guest")} · {complaint.contact} ·{" "}
        {formatDateTime(complaint.created_at, lang)}
      </p>
      <p className="wrap-anywhere whitespace-pre-line text-stone-900">{complaint.message}</p>
      {complaint.answer ? (
        <blockquote className="space-y-1 rounded-lg bg-stone-100 px-3.5 py-2.5">
          <p className="text-sm text-stone-600">
            {t("complaints.answered", { date: formatDateTime(complaint.answered_at!, lang) })}
          </p>
          <p className="wrap-anywhere whitespace-pre-line">{complaint.answer}</p>
        </blockquote>
      ) : (
        <AnswerForm id={complaint.id} guest={!complaint.name} />
      )}
    </article>
  );
}

function AnswerForm({ id, guest }: { id: string; guest: boolean }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const fieldId = useId();
  const [text, setText] = useState("");
  const [short, setShort] = useState(false);
  const send = useMutation({
    mutationFn: () =>
      withSession(async () => {
        const { error, response } = await api.POST(
          "/api/v1/admin/complaints/{complaint_id}/answer",
          { params: { path: { complaint_id: id } }, body: { answer: text.trim() } },
        );
        return { data: response.ok ? true : undefined, error, response };
      }),
    // The queue, the counts in the menu and the audit log all change.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: adminKey }),
  });
  const problem = short ? "admin.complaints.short" : send.error && adminErrorKey(send.error);

  function submit(event: FormEvent) {
    event.preventDefault();
    const tooShort = text.trim().length < MIN_WORDS;
    setShort(tooShort);
    if (!tooShort) send.mutate();
  }

  return (
    <form noValidate onSubmit={submit} className="space-y-2">
      <label htmlFor={fieldId} className="block text-sm font-medium">
        {t("admin.complaints.answer")}
      </label>
      <textarea
        id={fieldId}
        rows={3}
        maxLength={MAX_WORDS}
        value={text}
        onChange={(e) => setText(e.target.value)}
        className="field block py-2"
      />
      <p className="text-sm text-stone-600">
        {t(guest ? "admin.complaints.guestHint" : "admin.complaints.hint")}
      </p>
      {problem && (
        <p role="alert" className="text-sm text-red-700">
          {t(problem)}
        </p>
      )}
      <button type="submit" disabled={send.isPending} className="btn-primary">
        {t(send.isPending ? "admin.saving" : "admin.complaints.send")}
      </button>
    </form>
  );
}
