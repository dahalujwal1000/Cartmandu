import { useEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";

import { ApiError, type PaymentResult } from "../../api/client";
import { useCart } from "../cart/api";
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
  // Watched from the start, so confirming can refresh it before the result shows.
  const cart = useCart();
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
    <Outcome
      result={result}
      itemsAreBack={(cart.data?.item_count ?? 0) > 0}
      onRetry={() => confirm.mutate(params)}
      retrying={confirm.isPending}
    />
  );
}

type OutcomeProps = {
  result: PaymentResult;
  itemsAreBack: boolean;
  onRetry: () => void;
  retrying: boolean;
};

function Outcome({ result, itemsAreBack, onRetry, retrying }: OutcomeProps) {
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
  return (
    <Panel title={t("payment.return.failed")}>
      <p>
        {t(`payment.return.reasons.${reason}`, {
          defaultValue: t("payment.return.reasons.other"),
          method,
        })}
      </p>
      <p>{t(itemsAreBack ? "payment.return.backInCart" : "payment.return.failedBody")}</p>
      <div className="flex flex-wrap gap-3">
        <Link to={itemsAreBack ? "/cart" : "/products"} className="btn-primary">
          {t(itemsAreBack ? "payment.return.toCart" : "payment.return.keepShopping")}
        </Link>
        <Link to="/orders" className="btn-secondary">
          {t("orders.title")}
        </Link>
      </div>
    </Panel>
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
