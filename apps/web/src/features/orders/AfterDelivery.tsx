import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { OrderDetail } from "../../api/client";
import { formatDateTime } from "../../lib/dates";
import type { IssueKind } from "./api";
import { IssueForm } from "./IssueForm";
import { IssueNote } from "./IssueNote";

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
