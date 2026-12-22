import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";

import { api, type OrderDetail, type OrderSummary, type PaymentRedirect } from "../../api/client";
import { formatTime } from "../../lib/dates";
import { formatNpr } from "../../lib/money";
import { withSession } from "../cart/api";
import { cartErrorKey } from "../cart/errors";
import { goToPayment, ordersKey } from "./api";

type PaymentDue = NonNullable<OrderSummary["payment_due"]>;

/** Back to the payment page of an order that is not paid yet. */
export function PayButton({ order, due }: { order: OrderSummary; due: PaymentDue }) {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const pay = useMutation({
    mutationFn: () =>
      withSession<PaymentRedirect>(() =>
        api.POST("/api/v1/orders/{order_id}/pay", { params: { path: { order_id: order.id } } }),
      ),
    onSuccess: (redirect) => goToPayment(redirect),
    // Paid or cancelled in the meantime: show how the order stands now.
    onError: () => void queryClient.invalidateQueries({ queryKey: ordersKey }),
  });
  const { reset } = pay;
  // The browser's Back button can restore this page as it was left; it must not stay busy.
  useEffect(() => {
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) reset();
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, [reset]);

  const busy = pay.isPending || pay.isSuccess;
  const label = busy
    ? t("orders.pay.opening", { method: t(`checkout.payment.${due.method}`) })
    : t(order.payment_method === "cod" ? "orders.pay.deposit" : "orders.pay.button", {
        amount: formatNpr(due.amount_paisa, i18n.language),
      });
  return (
    <span className="inline-flex flex-col gap-1">
      <button type="button" onClick={() => pay.mutate()} disabled={busy} className="btn-primary">
        {label}
      </button>
      {pay.isError && (
        <span role="alert" className="text-sm text-red-700">
          {t(cartErrorKey(pay.error))}
        </span>
      )}
    </span>
  );
}

/** At the top of an unpaid order: what to pay, until when, and what happens otherwise. */
export function PayPanel({ order }: { order: OrderDetail }) {
  const { t, i18n } = useTranslation();
  if (order.status !== "PAYMENT_PENDING") return null;
  const due = order.payment_due;
  if (!due) {
    return (
      <p role="status" className="surface p-4 text-pretty text-stone-800 sm:px-6">
        {t("orders.pay.over")}
      </p>
    );
  }
  const ownShare = order.payment_method === "cod" ? order.deposit_paisa : order.total_paisa;
  return (
    <section aria-labelledby="pay-heading" className="surface space-y-3 p-5 sm:p-6">
      <h2 id="pay-heading" className="text-xl font-semibold">
        {t("orders.pay.title")}
      </h2>
      <p className="max-w-xl text-pretty text-stone-700">
        {t("orders.pay.beforeBack", {
          method: t(`checkout.payment.${due.method}`),
          time: formatTime(due.pay_by, i18n.language),
        })}
        {due.amount_paisa !== ownShare && <> {t("orders.pay.together")}</>}
      </p>
      <PayButton order={order} due={due} />
    </section>
  );
}
