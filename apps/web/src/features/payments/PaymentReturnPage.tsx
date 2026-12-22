import { useEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";

import { ApiError, type PaymentResult } from "../../api/client";
import { formatNumber } from "../../lib/money";
import { productName } from "../../lib/productName";
import { useConfirmPayment } from "../orders/api";

const REFUND_DUE = "paid_after_cancel_refund_due";

/**
 * eSewa, Khalti and the mock page send the buyer back here. The API checks the payment with
 * the gateway (never trusting these query parameters) and the page says what happened. A
 * paid order goes straight on to the orders page with the "placed" banner.
 */
export function PaymentReturnPage() {
  const { t } = useTranslation();
  const { paymentId = "" } = useParams();
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const confirm = useConfirmPayment(paymentId);
  // The gateway's return values, passed through as they are (the API accepts up to 20).
  const params = useMemo(
    () => Object.fromEntries([...search.entries()].slice(0, 20)) as Record<string, string>,
    [search],
  );

  // Confirm once on arrival. Confirming is idempotent, so a reload or a second tab is safe.
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    confirm.mutate(params);
  }, [confirm, params]);

  const result = confirm.data;
  useEffect(() => {
    if (result?.status === "completed" && result.failure_reason !== REFUND_DUE) {
      navigate(
        `/orders?placed=${encodeURIComponent(result.checkout_number)}&method=${result.method}`,
        { replace: true },
      );
    }
  }, [result, navigate]);

  if (confirm.isError) {
    const code = confirm.error instanceof ApiError ? confirm.error.problem.code : "unknown";
    const missing = code === "payment_not_found";
    return (
      <Panel title={t(missing ? "payment.return.notFound" : "payment.return.unreachable")}>
        <p>{t(missing ? "payment.return.notFoundBody" : "payment.return.unreachableBody")}</p>
        <div className="flex flex-wrap gap-3">
          {!missing && (
            <button type="button" className="btn-primary" onClick={() => confirm.mutate(params)}>
              {t("payment.return.tryAgain")}
            </button>
          )}
          <Link to="/orders" className="btn-secondary">
            {t("orders.title")}
          </Link>
        </div>
      </Panel>
    );
  }

  if (!result || (result.status === "completed" && result.failure_reason !== REFUND_DUE)) {
    return (
      <Panel title={t("payment.return.checking")} busy>
        <p>{t("payment.return.checkingBody")}</p>
      </Panel>
    );
  }

  return (
    <Outcome result={result} onRetry={() => confirm.mutate(params)} retrying={confirm.isPending} />
  );
}

type OutcomeProps = {
  result: PaymentResult;
  onRetry: () => void;
  retrying: boolean;
};

function Outcome({ result, onRetry, retrying }: OutcomeProps) {
  const { t } = useTranslation();
  const method = t(`checkout.payment.${result.method}`, { defaultValue: result.method });

  if (result.status === "initiated") {
    return (
      <Panel title={t("payment.return.pending", { method })}>
        <p>{t("payment.return.pendingBody")}</p>
        <div className="flex flex-wrap gap-3">
          <button type="button" className="btn-primary" onClick={onRetry} disabled={retrying}>
            {t("payment.return.checkAgain")}
          </button>
          <Link to="/orders" className="btn-secondary">
            {t("orders.title")}
          </Link>
        </div>
      </Panel>
    );
  }

  if (result.status === "completed") {
    // Paid, but the orders had already been cancelled (or timed out): the money goes back.
    return (
      <Panel title={t("payment.return.late")}>
        <p>{t("payment.return.lateBody", { method })}</p>
        <Link to="/orders" className="btn-secondary">
          {t("orders.title")}
        </Link>
      </Panel>
    );
  }

  const reason = result.failure_reason ?? "";
  const items = result.unpaid_items ?? [];
  const someAreBack = items.some((item) => item.in_cart > 0);
  return (
    <Panel title={t("payment.return.failed")}>
      <p>
        {t(`payment.return.reasons.${reason}`, {
          defaultValue: t("payment.return.reasons.other"),
          method,
        })}
      </p>
      <WhatCameBack items={items} />
      <div className="flex flex-wrap gap-3">
        <Link to={someAreBack ? "/cart" : "/products"} className="btn-primary">
          {t(someAreBack ? "payment.return.toCart" : "payment.return.keepShopping")}
        </Link>
        <Link to="/orders" className="btn-secondary">
          {t("orders.title")}
        </Link>
      </div>
    </Panel>
  );
}

/** What the API found in the cart just now: a withdrawn item, for example, does not come back. */
function WhatCameBack({ items }: { items: NonNullable<PaymentResult["unpaid_items"]> }) {
  const { t, i18n } = useTranslation();
  const missing = items.filter((item) => item.in_cart < item.quantity);
  if (items.length === 0) return <p>{t("payment.return.failedBody")}</p>;
  if (missing.length === 0) return <p>{t("payment.return.backInCart")}</p>;
  if (items.every((item) => item.in_cart === 0)) return <p>{t("payment.return.noneInCart")}</p>;
  return (
    <div className="space-y-2">
      <p id="not-back">{t("payment.return.notAllInCart")}</p>
      <ul
        aria-labelledby="not-back"
        className="list-disc space-y-1 pl-5 font-medium text-stone-900"
      >
        {missing.map((item, index) => (
          <li key={index}>
            {item.in_cart === 0
              ? productName(item, i18n.language)
              : t("payment.return.onlySome", {
                  name: productName(item, i18n.language),
                  back: formatNumber(item.in_cart, i18n.language),
                  ordered: formatNumber(item.quantity, i18n.language),
                })}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Panel({
  title,
  busy = false,
  children,
}: {
  title: string;
  busy?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section
      role="status"
      aria-busy={busy}
      aria-labelledby="payment-heading"
      className="surface mx-auto max-w-lg space-y-4 p-5 text-pretty text-stone-700 sm:p-7"
    >
      <h1 id="payment-heading" className="text-[1.6rem] leading-tight font-semibold text-stone-900">
        {title}
      </h1>
      {children}
    </section>
  );
}
