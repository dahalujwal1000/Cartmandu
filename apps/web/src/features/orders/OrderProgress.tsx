import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";

import type { OrderDetail, OrderStatus, TrackedOrder } from "../../api/client";
import { MoneyThread } from "../../components/MoneyThread";
import { formatNpr } from "../../lib/money";
import { ArrivalNote } from "./ArrivalNote";
import { handover } from "./handover";
import { ShipPromise } from "./ShipPromise";

type Step = "placed" | "paid" | "shipped" | "atDoor" | "delivered";

const PREPAID_STEPS: Step[] = ["placed", "paid", "shipped", "atDoor", "delivered"];
const CASH_STEPS: Step[] = ["placed", "shipped", "atDoor", "delivered"];

// How far along the happy path each state is.
const REACHED: Partial<Record<OrderStatus, Step>> = {
  PLACED: "placed",
  PAYMENT_PENDING: "placed",
  COD_PENDING: "placed",
  PAID_HELD: "paid",
  SHIPPED: "shipped",
  FAILED_DELIVERY: "shipped",
  DELIVERED_AWAITING_OTP: "atDoor",
  COMPLETED: "delivered",
  RETURN_REQUESTED: "delivered",
};

export const ON_ITS_WAY: OrderStatus[] = [
  "PLACED",
  "COD_PENDING",
  "PAID_HELD",
  "SHIPPED",
  "FAILED_DELIVERY",
];

type Travelling = Pick<TrackedOrder, "status" | "events" | "payment_method">;

/** The step an order is at. A reported order keeps the last step it had reached. */
function stepOf(order: Travelling): Step | undefined {
  const states = [order.status, ...order.events.map((event) => event.status).reverse()];
  return states.map((status) => REACHED[status]).find((step) => step !== undefined);
}

/** The steps of an order, and which of them it has reached (-1: none). The Android app has the same
 * rule (tests/shared/shopRules.json). */
export function threadOf(order: Travelling): { steps: Step[]; current: number } {
  const steps = order.payment_method === "cod" ? CASH_STEPS : PREPAID_STEPS;
  const step = stepOf(order);
  return { steps, current: step ? steps.indexOf(step) : -1 };
}

/** How far the order has come, as a thread with a knot for each step. */
export function OrderThread({ order }: { order: Travelling & { pickup?: boolean } }) {
  const { t } = useTranslation();
  const { steps, current } = threadOf(order);
  return (
    <MoneyThread
      current={current}
      steps={steps.map((key) => ({ key, label: t(`orders.steps.${key}`, handover(order)) }))}
    />
  );
}

/** The order's thread, with when it comes and where the buyer's money is. */
export function OrderProgress({ order }: { order: OrderDetail }) {
  const { t, i18n } = useTranslation();
  const onItsWay = ON_ITS_WAY.includes(order.status);
  const money = moneyLine(order, i18n.language, t);

  return (
    <section aria-labelledby="progress-heading" className="surface space-y-5 p-4 sm:p-6">
      <h2 id="progress-heading" className="sr-only">
        {t("orders.progress")}
      </h2>
      <OrderThread order={order} />
      {(onItsWay || money) && (
        <div className="space-y-1.5 border-t border-stone-100 pt-4 text-sm">
          {order.status === "FAILED_DELIVERY" && order.door_problem && (
            <p className="font-medium text-stone-900">
              {t("orders.door.gaveBack", {
                problem: t(`orders.after.reason.${order.door_problem.problem}`),
              })}
            </p>
          )}
          {onItsWay && <ArrivalNote order={order} />}
          {money && <p className={money.tone}>{money.text}</p>}
          <ShipPromise order={order} />
          {onItsWay && order.delivery_code_on_page && (
            <p className="text-stone-700">{t("orders.code.comesHere", handover(order))}</p>
          )}
        </div>
      )}
    </section>
  );
}

/** Where the buyer's money is right now, in one plain sentence. Only states where the sentence
 * is certainly true; unpaid, returned and reported orders say nothing. */
function moneyLine(order: OrderDetail, lang: string, t: TFunction) {
  if (order.status === "COMPLETED") {
    return { text: t("orders.moneyReleased"), tone: "text-juniper-700" };
  }
  if (order.payment_method !== "cod") {
    const held = ["PAID_HELD", "SHIPPED", "FAILED_DELIVERY", "DELIVERED_AWAITING_OTP"];
    return held.includes(order.status)
      ? { text: t("orders.heldNote"), tone: "text-brass-800" }
      : null;
  }
  if (!ON_ITS_WAY.includes(order.status)) return null;
  const amount = formatNpr(order.total_paisa - order.deposit_paisa, lang);
  return {
    text: t("orders.cashOnArrival", { amount, ...handover(order) }),
    tone: "text-stone-700",
  };
}
