import { useTranslation } from "react-i18next";

import type { CaseOrder, DisputeCase } from "../../api/client";
import { LastDay } from "../../components/LastDay";
import { formatDateTime, formatDay } from "../../lib/dates";
import { districtName } from "../../lib/districtName";
import { formatNpr, formatNumber } from "../../lib/money";
import { optionText } from "../../lib/options";
import { CaseRecord, type Issue } from "../orders/CaseRecord";

/** After these, no money held and none to collect means the seller already has it. */
const DELIVERED = new Set(["COMPLETED", "RETURN_REQUESTED", "DISPUTED"]);
/** Before these, the rider can still bring the cash. */
const ENDED = new Set([...DELIVERED, "FAILED_DELIVERY", "REFUNDED", "CANCELLED"]);

/** What every admin case shows: who, what, how much is held, and what happened at the door. */
export function CaseFacts({
  order,
  issue,
  untitled = false,
}: {
  order: CaseOrder;
  /** What the buyer reported, and what the seller said to it. */
  issue?: DisputeCase["issue"];
  /** The row above already names the order. */
  untitled?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const delivery = order.delivery;
  const cash = order.cash_at_door_paisa;
  const paidOut = order.held_paisa === 0 && cash === 0 && DELIVERED.has(order.status);
  // What the buyer said, there or at the door, is not repeated; a seller's own note is.
  const repeated = order.why === issue?.reason || order.why?.startsWith("problem_found");
  const why = repeated ? null : order.why;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        {!untitled && (
          <h2 className="panel-title">{t("orders.number", { number: order.number })}</h2>
        )}
        <p className="text-sm text-stone-600">
          {t("admin.case.since", {
            status: t(`orders.status.${order.status}`, { context: "staff" }),
            at: formatDateTime(order.since, lang),
          })}
        </p>
      </div>
      {issue && <SellerHasUntil issue={issue} />}
      {issue && <CaseRecord issue={issue} />}
      <dl className="grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
        <Fact label={t("admin.case.seller")} value={order.seller_name} phone={order.seller_phone} />
        <Fact label={t("admin.case.buyer")} value={order.buyer_name} phone={order.buyer_phone} />
        {delivery?.rider_name && (
          <Fact
            label={t("admin.case.riderName")}
            value={delivery.rider_name}
            phone={delivery.rider_phone}
          />
        )}
        <Fact
          label={t("admin.case.deliverTo")}
          value={districtName(order.deliver_to_district, lang)}
        />
        <Fact
          label={t("admin.case.payment")}
          value={`${t(`checkout.payment.${order.payment_method}`)} · ${formatNpr(order.total_paisa, lang)}`}
        />
        <Fact
          label={t("admin.case.items")}
          value={order.items
            .map((item) => {
              const option = optionText(item.variant_attributes, t);
              const name = option ? `${item.name_en} (${option})` : item.name_en;
              return t("admin.case.item", { name, qty: item.quantity });
            })
            .join(", ")}
        />
        <Fact label={t("admin.case.placed")} value={formatDateTime(order.placed_at, lang)} />
      </dl>
      {/* Brass: money Cartmandu holds for the buyer until someone decides. */}
      <div className="flex flex-wrap gap-x-6 gap-y-1 rounded-xl bg-brass-50 px-4 py-3 text-brass-900">
        {paidOut ? (
          <p>{t("admin.case.paidOut")}</p>
        ) : (
          <p>
            {t("admin.case.held")}{" "}
            <span className="money text-lg font-bold">{formatNpr(order.held_paisa, lang)}</span>
          </p>
        )}
        {cash > 0 && (
          <p>
            {t(ENDED.has(order.status) ? "admin.case.cashAtDoor" : "admin.case.cashToCollect")}{" "}
            <span className="money font-semibold">{formatNpr(cash, lang)}</span>
          </p>
        )}
      </div>
      {why && (
        <p className="text-sm text-pretty text-stone-800">
          <span className="text-stone-600">{t("admin.case.why")}: </span>
          <Why text={why} />
        </p>
      )}
      {delivery?.problem && (
        <p className="text-sm text-pretty text-stone-800">
          <span className="text-stone-600">{t("admin.case.atTheDoor")}: </span>
          {t(`orders.after.reason.${delivery.problem}`)}
          {delivery.problem_note && <> “{delivery.problem_note}”</>}
        </p>
      )}
      {delivery && (
        <p className="text-sm text-pretty text-stone-600">
          {[
            t("admin.case.attempts", {
              count: delivery.attempts,
              number: formatNumber(delivery.attempts, lang),
            }),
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

/** Until that day Cartmandu leaves a return to the seller (ADR 0042). */
function SellerHasUntil({ issue }: { issue: Issue }) {
  const { t, i18n } = useTranslation();
  if (!issue.answer_by) return null;
  const step = issue.accepted_at ? "finish" : "answer";
  return (
    <LastDay urgent={issue.late}>
      {t(`admin.case.${issue.late ? "late" : "until"}.${step}`, {
        date: formatDay(issue.answer_by, i18n.language),
      })}
    </LastDay>
  );
}

function Fact({ label, value, phone }: { label: string; value: string; phone?: string | null }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-2">
      <dt className="text-stone-600">{label}:</dt>
      <dd className="min-w-0 break-words text-stone-900">
        {value}
        {phone && (
          <a
            href={`tel:${phone}`}
            className="money ml-2 inline-flex items-center py-1 font-semibold text-brand-700 underline max-sm:min-h-11"
          >
            {phone}
          </a>
        )}
      </dd>
    </div>
  );
}

const BUYER_REASONS = new Set(["damaged", "wrong_item", "not_as_described", "missing_items"]);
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
  if (BUYER_REASONS.has(text)) return <>{t(`orders.after.reason.${text}`)}</>;
  return <span lang="en">{text}</span>;
}
