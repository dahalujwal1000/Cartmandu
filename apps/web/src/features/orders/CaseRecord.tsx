import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import type { SellerReturn } from "../../api/client";
import { formatDateTime } from "../../lib/dates";
import { PhotoLinks } from "../media/PhotoLinks";

export type Issue = NonNullable<SellerReturn["issue"]>;

/** A return or a report, in order: what the buyer sent, how the item goes back, and the seller's
 * side. The buyer, the seller and Cartmandu read the same record (ADR 0042). */
export function CaseRecord({ issue, mine = false }: { issue: Issue; mine?: boolean }) {
  const { t } = useTranslation();
  return (
    <ol className="space-y-3 rounded-lg bg-stone-100 p-3">
      <Entry
        title={t(`orders.after.reason.${issue.reason}`)}
        at={issue.created_at}
        text={issue.details}
      >
        <PhotoLinks photos={issue.photos ?? []} alt="reviews.photoAlt" />
      </Entry>
      {issue.accepted_at && (
        <Entry title={t("orders.after.accepted")} at={issue.accepted_at} text={issue.accept_note} />
      )}
      {issue.answer && (
        <Entry
          title={t(mine ? "orders.after.yourSide" : "orders.after.sellerSide")}
          at={issue.answer.at}
          text={issue.answer.text}
        >
          <PhotoLinks photos={issue.answer.photos} alt="orders.after.sellerPhoto" />
        </Entry>
      )}
    </ol>
  );
}

function Entry({
  title,
  at,
  text,
  children,
}: {
  title: string;
  at: string;
  text: string;
  children?: ReactNode;
}) {
  const { i18n } = useTranslation();
  return (
    <li className="space-y-2 not-first:border-t not-first:border-stone-200 not-first:pt-3">
      <div>
        <p className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="font-medium">{title}</span>
          <time dateTime={at} className="text-sm text-stone-600">
            {formatDateTime(at, i18n.language)}
          </time>
        </p>
        {text && <p className="whitespace-pre-line text-pretty text-stone-700">{text}</p>}
      </div>
      {children}
    </li>
  );
}
