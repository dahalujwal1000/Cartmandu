import { useId } from "react";
import { useTranslation } from "react-i18next";

import type { Complaint } from "../../api/client";
import { formatDateTime, formatDay } from "../../lib/dates";

/** One complaint: what was written, and the answer or the last day for it. */
export function ComplaintCard({ complaint }: { complaint: Complaint }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const id = useId();
  return (
    <article aria-labelledby={id} className="surface space-y-3 p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 id={id} className="font-sans text-lg font-semibold tracking-normal">
          {t("complaints.one", { number: complaint.number })}
        </h3>
        {!complaint.answered_at && (
          <p className="text-sm font-semibold text-stone-800">
            {t("complaints.answerBy", {
              date: formatDay(complaint.answer_by, lang, { bs: true }),
            })}
          </p>
        )}
      </div>
      <p className="text-sm text-stone-600">
        {t(`complaints.topics.${complaint.topic}`)}
        {complaint.order_number && ` · ${complaint.order_number}`} ·{" "}
        {formatDateTime(complaint.created_at, lang)}
      </p>
      <p className="wrap-anywhere whitespace-pre-line text-stone-800">{complaint.message}</p>
      {complaint.answer && (
        <div className="space-y-1 rounded-lg bg-juniper-50 px-3.5 py-3">
          <p className="text-sm font-semibold text-juniper-800">
            {t("complaints.answered", {
              date: formatDateTime(complaint.answered_at!, lang),
            })}
          </p>
          <p className="wrap-anywhere whitespace-pre-line text-stone-900">{complaint.answer}</p>
        </div>
      )}
    </article>
  );
}
