import { useState } from "react";
import { useTranslation } from "react-i18next";

import { ApiError, type OrderDetail } from "../../api/client";
import { formatDateTime } from "../../lib/dates";
import { cartErrorKey } from "../cart/errors";
import { type IssueKind, type IssueReason, useOpenIssue } from "./api";

type Issue = NonNullable<OrderDetail["issues"]>[number];

const REASONS: IssueReason[] = [
  "damaged",
  "wrong_item",
  "not_as_described",
  "missing_items",
  "other",
];

/** After delivery: return the order or report a problem, within the return window (ADR 0022). */
export function AfterDelivery({ order }: { order: OrderDetail }) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState<IssueKind | null>(null);
  const sent = order.issues ?? [];

  if (!order.can_return && !order.can_report && sent.length === 0) return null;
  return (
    <section aria-labelledby="after-heading" className="surface space-y-3 p-4 sm:p-6">
      <h2 id="after-heading" className="font-sans text-base font-semibold tracking-normal">
        {t("orders.after.title")}
      </h2>
      {sent.map((issue) => (
        <IssueNote key={issue.kind} issue={issue} events={order.events} />
      ))}
      {order.return_until && (order.can_return || order.can_report) && (
        <p className="text-sm text-stone-700">
          {t("orders.after.until", {
            date: formatDateTime(order.return_until, i18n.language, { bs: true }),
          })}
        </p>
      )}
      {open ? (
        <IssueForm order={order} kind={open} onDone={() => setOpen(null)} />
      ) : (
        <div className="flex flex-wrap gap-2">
          {order.can_return && (
            <button type="button" className="btn-secondary" onClick={() => setOpen("return")}>
              {t("orders.after.returnButton")}
            </button>
          )}
          {order.can_report && (
            <button type="button" className="btn-secondary" onClick={() => setOpen("problem")}>
              {t("orders.after.reportButton")}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

/** What the buyer sent, and what became of it: the first decision after they asked. */
function IssueNote({ issue, events }: { issue: Issue; events: OrderDetail["events"] }) {
  const { t } = useTranslation();
  const isReturn = issue.kind === "return";
  const asked = isReturn ? "RETURN_REQUESTED" : "DISPUTED";
  const start = events.findIndex((event) => event.status === asked && event.by === "buyer");
  const later = start < 0 ? [] : events.slice(start + 1);
  const decision = later.find((e) => e.status === "REFUNDED" || e.status === "COMPLETED");

  let text = t(isReturn ? "orders.after.returnSent" : "orders.after.reportSent");
  if (decision?.status === "REFUNDED") {
    text = t(isReturn ? "orders.after.returnAccepted" : "orders.after.reportAccepted");
  } else if (decision) {
    text = t(isReturn ? "orders.after.returnRefused" : "orders.after.reportRefused");
  } else if (isReturn && later.some((event) => event.status === "DISPUTED")) {
    text = t("orders.after.returnEscalated");
  }
  return (
    <p role="status" className="rounded-lg bg-stone-100 p-3 text-pretty">
      {text}
      {decision?.status === "COMPLETED" && decision.reason && (
        <> {t("orders.after.decisionReason", { reason: decision.reason })}</>
      )}
      <span className="mt-1 block text-sm text-stone-600">
        {t(`orders.after.reason.${issue.reason}`)}
        {issue.details && <> · {issue.details}</>}
      </span>
    </p>
  );
}

function IssueForm({
  order,
  kind,
  onDone,
}: {
  order: OrderDetail;
  kind: IssueKind;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const send = useOpenIssue(order.id, kind);
  const [reason, setReason] = useState<IssueReason | null>(null);
  const [details, setDetails] = useState("");
  const [missing, setMissing] = useState<"reason" | "details" | null>(null);

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!reason) return setMissing("reason");
        if (reason === "other" && details.trim().length < 10) return setMissing("details");
        setMissing(null);
        send.mutate({ reason, details: details.trim() }, { onSuccess: onDone });
      }}
      className="space-y-3 rounded-xl border border-stone-200 bg-white p-4"
    >
      <fieldset className="space-y-2">
        <legend className="font-medium">{t("orders.after.reasonLabel")}</legend>
        {REASONS.map((r) => (
          <label key={r} className="flex items-center gap-2">
            <input
              type="radio"
              name="issue-reason"
              value={r}
              checked={reason === r}
              onChange={() => setReason(r)}
            />
            {t(`orders.after.reason.${r}`)}
          </label>
        ))}
        {missing === "reason" && (
          <p role="alert" className="text-sm text-red-700">
            {t("orders.after.reasonNeeded")}
          </p>
        )}
      </fieldset>
      <label className="block space-y-1 text-sm">
        <span>{t("orders.after.detailsLabel")}</span>
        <textarea
          value={details}
          maxLength={1000}
          rows={3}
          onChange={(e) => setDetails(e.target.value)}
          className="field"
        />
      </label>
      {missing === "details" && (
        <p role="alert" className="text-sm text-red-700">
          {t("orders.after.detailsNeeded")}
        </p>
      )}
      {send.error && (
        <p role="alert" className="text-sm text-red-700">
          {t(issueErrorKey(send.error))}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={send.isPending} className="btn-primary">
          {t(kind === "return" ? "orders.after.sendReturn" : "orders.after.sendReport")}
        </button>
        <button type="button" onClick={onDone} className="btn-secondary">
          {t("common.cancel")}
        </button>
      </div>
    </form>
  );
}

/** The window can close, or the request was already sent from another tab. */
function issueErrorKey(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.problem.code === "transition_guard_failed") return "orders.after.windowClosed";
    if (error.problem.code === "issue_exists") return "orders.after.alreadySent";
    if (error.problem.code === "illegal_transition") return "orders.after.notNow";
  }
  return cartErrorKey(error);
}
