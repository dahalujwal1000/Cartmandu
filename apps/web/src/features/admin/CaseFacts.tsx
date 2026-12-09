import { useTranslation } from "react-i18next";

import type { CaseOrder } from "../../api/client";
import { formatDateTime } from "../../lib/dates";
import { formatNpr, formatNumber } from "../../lib/money";

/** What every admin case shows: who, what, how much is held, and what happened at the door. */
export function CaseFacts({ order }: { order: CaseOrder }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const delivery = order.delivery;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-lg font-semibold text-stone-900">
          {t("orders.number", { number: order.number })}
        </h2>
        <p className="text-sm text-stone-600">
          {t("admin.case.since", {
            status: t(`orders.status.${order.status}`),
            at: formatDateTime(order.since, lang),
          })}
        </p>
      </div>
      <dl className="grid gap-x-6 gap-y-1.5 text-[0.95rem] sm:grid-cols-2">
        <Fact label={t("admin.case.seller")} value={order.seller_name} />
        <Fact label={t("admin.case.buyer")} value={order.buyer_name} />
        <Fact label={t("admin.case.deliverTo")} value={order.deliver_to_district} />
        <Fact
          label={t("admin.case.payment")}
          value={`${t(`checkout.payment.${order.payment_method}`)} · ${formatNpr(order.total_paisa, lang)}`}
        />
        <Fact
          label={t("admin.case.items")}
          value={order.items
            .map((item) => t("admin.case.item", { name: item.name_en, qty: item.quantity }))
            .join(", ")}
        />
        <Fact label={t("admin.case.placed")} value={formatDateTime(order.placed_at, lang)} />
      </dl>
      {/* Brass: money Cartmandu holds for the buyer until someone decides. */}
      <div className="flex flex-wrap gap-x-6 gap-y-1 rounded-xl bg-brass-50 px-4 py-3 text-brass-900">
        <p>
          {t("admin.case.held")}{" "}
          <span className="money font-display text-lg font-semibold">
            {formatNpr(order.held_paisa, lang)}
          </span>
        </p>
        {order.cash_at_door_paisa > 0 && (
          <p>
            {t("admin.case.cashAtDoor")}{" "}
            <span className="money font-semibold">{formatNpr(order.cash_at_door_paisa, lang)}</span>
          </p>
        )}
      </div>
      {order.why && (
        <p className="text-[0.95rem] text-pretty text-stone-800">
          <span className="text-stone-600">{t("admin.case.why")}: </span>
          <Why text={order.why} />
        </p>
      )}
      {delivery && (
        <p className="text-sm text-pretty text-stone-600">
          {[
            t("admin.case.attempts", {
              count: delivery.attempts,
              number: formatNumber(delivery.attempts, lang),
            }),
            delivery.rider_name && t("admin.case.rider", { name: delivery.rider_name }),
            delivery.wrong_codes > 0 && t("admin.case.wrongCodes", { count: delivery.wrong_codes }),
            delivery.code_resends > 0 && t("admin.case.resends", { count: delivery.code_resends }),
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-wrap gap-x-2">
      <dt className="text-stone-600">{label}:</dt>
      <dd className="min-w-0 break-words text-stone-900">{value}</dd>
    </div>
  );
}

const FAILURE_REASONS = new Set(["not_home", "refused", "wrong_address", "unreachable", "other"]);

/** A rider's failure is stored as "reason" or "reason: note"; anything else is free text. */
function Why({ text }: { text: string }) {
  const { t } = useTranslation();
  const [code, ...rest] = text.split(":");
  if (code && FAILURE_REASONS.has(code)) {
    const note = rest.join(":").trim();
    return (
      <>
        {t(`rider.reasons.${code}`)}
        {note && (
          <>
            {" ("}
            <span lang="en">{note}</span>
            {")"}
          </>
        )}
      </>
    );
  }
  return <span lang="en">{text}</span>;
}
