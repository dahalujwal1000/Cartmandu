import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router-dom";

import { formatNpr } from "../../lib/money";

const RETURN_PATH = "/checkout/payment/";
// A payment id goes into the QR image's address, so it must be a plain id (a UUID in the app).
const PAYMENT_ID = /^[A-Za-z0-9-]{1,64}$/;

/**
 * The stand-in for eSewa, Khalti, Fonepay QR or ConnectIPS when a gateway runs in mock mode
 * (development and tests only; the API refuses mock mode in production). It sends the buyer
 * back with a made-up result, which the API reads back in place of a real gateway check.
 * Fonepay shows the payment's QR code (N5): scanning it opens this same page.
 */
export function MockPayPage() {
  const { t, i18n } = useTranslation();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const method = params.get("method") ?? "";
  const amount = Number(params.get("amount"));
  const back = returnPath(params.get("return"));
  const paymentId = params.get("payment") ?? "";
  const qr = method === "fonepay";

  if (!back || !Number.isInteger(amount) || amount <= 0 || (qr && !PAYMENT_ID.test(paymentId))) {
    return (
      <section className="surface mx-auto max-w-md space-y-3 p-6">
        <h1 className="text-2xl font-semibold">{t("payment.mock.invalid")}</h1>
      </section>
    );
  }

  const methodName = t(`checkout.payment.${method}`, { defaultValue: method });
  const finish = (outcome: "success" | "failure") => {
    const result = new URLSearchParams({ status: outcome });
    if (outcome === "success") result.set("ref", `MOCK-${crypto.randomUUID().slice(0, 8)}`);
    navigate(`${back}?${result.toString()}`, { replace: true });
  };

  return (
    <section
      aria-labelledby="mock-heading"
      className="surface mx-auto max-w-md overflow-hidden text-center"
    >
      <div className="space-y-2 px-6 pt-7 pb-6">
        <h1 id="mock-heading" className="text-[1.6rem] leading-tight font-semibold">
          {t("payment.mock.title", { method: methodName })}
        </h1>
        <p className="money font-display text-4xl font-semibold text-stone-900">
          {formatNpr(amount, i18n.language)}
        </p>
        {qr && (
          <figure className="space-y-2 pt-2">
            <img
              src={`/api/v1/payments/${paymentId}/qr`}
              alt={t("payment.mock.qrAlt", {
                amount: formatNpr(amount, i18n.language),
                method: methodName,
              })}
              width={240}
              height={240}
              className="mx-auto size-60 rounded-lg border border-stone-200 bg-white p-2"
            />
            <figcaption className="text-sm text-pretty text-stone-700">
              {t("payment.mock.qrScan")}
            </figcaption>
          </figure>
        )}
        <p className="text-sm text-pretty text-stone-600">{t("payment.mock.note")}</p>
      </div>
      <div className="flex flex-col gap-3 border-t border-stone-200 bg-stone-50 px-6 py-5">
        <button type="button" className="btn-primary min-h-12" onClick={() => finish("success")}>
          {qr ? t("payment.mock.paid") : t("payment.mock.pay")}
        </button>
        <button type="button" className="btn-secondary" onClick={() => finish("failure")}>
          {t("payment.mock.cancel")}
        </button>
      </div>
    </section>
  );
}

/** Only this app's payment return page is a valid place to go back to (no open redirect). */
function returnPath(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value, window.location.origin);
    const ownPage = url.origin === window.location.origin && url.pathname.startsWith(RETURN_PATH);
    return ownPage && !url.search ? url.pathname : null;
  } catch {
    return null;
  }
}
