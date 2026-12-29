import { useTranslation } from "react-i18next";

import type { OrderStatus } from "../../api/client";
import { handover } from "./handover";

// Colour carries meaning only with the words beside it: juniper done, brass money held,
// amber needs attention, stone closed, indigo in progress.
const TONE: Record<OrderStatus, string> = {
  PLACED: "bg-brand-50 text-brand-800",
  PAYMENT_PENDING: "bg-amber-50 text-amber-900",
  PAID_HELD: "bg-brass-100 text-brass-900",
  COD_PENDING: "bg-brand-50 text-brand-800",
  SHIPPED: "bg-brand-50 text-brand-800",
  DELIVERED_AWAITING_OTP: "bg-brand-100 text-brand-900",
  COMPLETED: "bg-juniper-50 text-juniper-800",
  FAILED_DELIVERY: "bg-amber-50 text-amber-900",
  RETURN_REQUESTED: "bg-amber-50 text-amber-900",
  DISPUTED: "bg-amber-50 text-amber-900",
  REFUNDED: "bg-stone-100 text-stone-700",
  CANCELLED: "bg-stone-100 text-stone-700",
};

export const ORDER_STATUSES = Object.keys(TONE) as OrderStatus[];

/** `forStaff`: worded for the seller or an admin; the default speaks to the buyer. */
export function OrderStatusBadge({
  status,
  pickup,
  forStaff,
}: {
  status: OrderStatus;
  /** The buyer collects it. */
  pickup?: boolean;
  forStaff?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <span
      className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${TONE[status]}`}
    >
      {t(`orders.status.${status}`, forStaff ? { context: "staff" } : handover({ pickup }))}
    </span>
  );
}
