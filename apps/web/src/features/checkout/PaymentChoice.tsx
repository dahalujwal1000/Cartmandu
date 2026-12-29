import { useTranslation } from "react-i18next";

import type { CheckoutQuote } from "../../api/client";
import { formatNpr } from "../../lib/money";

const REASON_KEYS = {
  cod_not_offered: "checkout.payment.codNotOffered",
  cod_not_in_area: "checkout.payment.codNotInArea",
  coming_soon: "checkout.payment.comingSoon",
  deposit_unavailable: "checkout.payment.depositUnavailable",
} as const;

/** How the order is paid, or why a way is not possible; and a deposit, when the order needs one. */
export function PaymentChoice({
  quote,
  method,
  onMethod,
  gateways,
  depositMethod,
  onDepositMethod,
}: {
  quote: CheckoutQuote;
  method: string;
  onMethod: (method: string) => void;
  /** What a deposit can be paid with. */
  gateways: CheckoutQuote["payment_options"];
  depositMethod: string;
  onDepositMethod: (method: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const cod = quote.payment_options.find((o) => o.method === "cod");
  const deposit = cod?.deposit_paisa ?? 0;
  const depositReasons = cod?.deposit_reasons ?? [];
  const needsDeposit = method === "cod" && deposit > 0;
  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-sm font-semibold text-stone-600">
        {t("checkout.paymentStep")}
      </legend>
      {quote.payment_options.map((option) => (
        <label
          key={option.method}
          className={`flex min-h-13 items-center gap-3 rounded-lg border px-3.5 py-3 ${
            !option.available
              ? "border-stone-200 bg-stone-50 text-stone-500"
              : method === option.method
                ? "cursor-pointer border-brand-600 bg-brand-50 ring-1 ring-brand-600"
                : "cursor-pointer border-stone-200 hover:border-stone-300"
          }`}
        >
          <input
            type="radio"
            name="payment"
            value={option.method}
            disabled={!option.available}
            checked={method === option.method}
            onChange={() => onMethod(option.method)}
          />
          <span className="flex-1 font-semibold">{t(`checkout.payment.${option.method}`)}</span>
          {option.reason && (
            <span className="text-right text-xs">{t(REASON_KEYS[option.reason])}</span>
          )}
        </label>
      ))}
      {needsDeposit && (
        <div className="space-y-2 rounded-lg border border-brass-200 bg-brass-50 p-3.5 text-sm text-brass-900">
          <p>
            {t("checkout.depositNote", {
              deposit: formatNpr(deposit, lang),
              rest: formatNpr(quote.total_paisa - deposit, lang),
            })}
          </p>
          {depositReasons.length > 0 && (
            <div>
              <p>{t("checkout.depositWhy")}</p>
              <ul className="list-disc space-y-0.5 pl-5">
                {depositReasons.map((code) => (
                  <li key={code}>{t(`risk.reasons.${code}`)}</li>
                ))}
              </ul>
            </div>
          )}
          <label className="flex items-center gap-2">
            <span>{t("checkout.depositWith")}</span>
            <select
              value={depositMethod}
              onChange={(e) => onDepositMethod(e.target.value)}
              className="field w-auto"
            >
              {gateways.map((g) => (
                <option key={g.method} value={g.method}>
                  {t(`checkout.payment.${g.method}`)}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
    </fieldset>
  );
}
