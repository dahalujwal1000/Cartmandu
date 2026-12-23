import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";

import type { OrderDetail } from "../../api/client";
import { formatDay } from "../../lib/dates";
import { CaseRecord, type Issue } from "./CaseRecord";

type Events = OrderDetail["events"];

/** How a return or a report stands now, above what each side has said so far. */
export function IssueNote({ issue, events }: { issue: Issue; events: Events }) {
  const { t, i18n } = useTranslation();
  return (
    <div className="space-y-2">
      <p role="status" className="font-medium text-pretty">
        {whereItStands(issue, events, t, i18n.language)}
      </p>
      <CaseRecord issue={issue} />
    </div>
  );
}

/** The first decision after the buyer asked, or else whose turn it is and until when. */
function whereItStands(issue: Issue, events: Events, t: TFunction, language: string): string {
  const isReturn = issue.kind === "return";
  const asked = isReturn ? "RETURN_REQUESTED" : "DISPUTED";
  const start = events.findIndex((event) => event.status === asked && event.by === "buyer");
  const later = start < 0 ? [] : events.slice(start + 1);
  const decision = later.find((e) => e.status === "REFUNDED" || e.status === "COMPLETED");

  if (decision?.status === "REFUNDED") {
    return t(isReturn ? "orders.after.returnAccepted" : "orders.after.reportAccepted");
  }
  if (decision) {
    const refused = t(isReturn ? "orders.after.returnRefused" : "orders.after.reportRefused");
    if (!decision.reason) return refused;
    return `${refused} ${t("orders.after.decisionReason", { reason: decision.reason })}`;
  }
  if (!isReturn) return t("orders.after.reportSent");
  if (later.some((event) => event.status === "DISPUTED")) return t("orders.after.returnEscalated");
  if (!issue.answer_by) return t("orders.after.returnSent");
  const step = issue.accepted_at ? "finish" : "answer";
  return t(`orders.after.${issue.late ? "late" : "wait"}.${step}`, {
    date: formatDay(issue.answer_by, language),
  });
}
