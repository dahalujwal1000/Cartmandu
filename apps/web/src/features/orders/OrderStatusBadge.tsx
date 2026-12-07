import { useTranslation } from "react-i18next";

import type { OrderStatus } from "../../api/client";

// Colour carries meaning only with the words beside it: green done, amber needs attention,
// stone closed, teal in progress.
const TONE: Record<OrderStatus, string> = {
  PLACED: "bg-brand-50 text-brand-800",
  PAYMENT_PENDING: "bg-amber-50 text-amber-900",
  PAID_HELD: "bg-brand-50 text-brand-800",
  COD_PENDING: "bg-brand-50 text-brand-800",
  SHIPPED: "bg-brand-50 text-brand-800",
  DELIVERED_AWAITING_OTP: "bg-amber-50 text-amber-900",
  COMPLETED: "bg-emerald-50 text-emerald-800",
  FAILED_DELIVERY: "bg-amber-50 text-amber-900",
  RETURN_REQUESTED: "bg-amber-50 text-amber-900",
  DISPUTED: "bg-amber-50 text-amber-900",
  REFUNDED: "bg-stone-100 text-stone-700",
  CANCELLED: "bg-stone-100 text-stone-700",
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const { t } = useTranslation();
  return (
    <span
      className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${TONE[status]}`}
    >
      {t(`orders.status.${status}`)}
    </span>
  );
}
