import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { CouponResult } from "../../api/client";
import { formatNpr } from "../../lib/money";

type Props = {
  result: CouponResult | undefined;
  busy: boolean;
  failed: boolean;
  onApply: (code: string) => void;
  onRemove: () => void;
};

/** Type a coupon code at review; the quote shows whether it applied and what it saves. */
export function CouponBox({ result, busy, failed, onApply, onRemove }: Props) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [code, setCode] = useState(result && !result.applied ? result.code : "");

  if (result?.applied) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-juniper-700/25 bg-juniper-50 px-3.5 py-2 text-sm text-juniper-800">
        <p role="status">
          {t("checkout.coupon.applied", {
            code: result.code,
            amount: formatNpr(result.discount_paisa, lang),
          })}
        </p>
        <button
          type="button"
          onClick={onRemove}
          className="inline-flex min-h-11 items-center font-semibold underline"
        >
          {t("checkout.coupon.remove")}
        </button>
      </div>
    );
  }

  const message = failed
    ? t("checkout.coupon.failed")
    : result?.reason
      ? t(`checkout.coupon.reasons.${result.reason}`, {
          amount: formatNpr(result.min_order_paisa ?? 0, lang),
        })
      : null;
  return (
    <form
      className="space-y-1.5"
      onSubmit={(event) => {
        event.preventDefault();
        const typed = code.trim();
        if (!busy && typed) onApply(typed);
      }}
    >
      <label htmlFor="coupon-code" className="block text-sm font-semibold text-stone-600">
        {t("checkout.coupon.label")}
      </label>
      <div className="flex gap-2">
        <input
          id="coupon-code"
          disabled={busy}
          value={code}
          onChange={(event) => setCode(event.target.value)}
          autoComplete="off"
          autoCapitalize="characters"
          enterKeyHint="done"
          spellCheck={false}
          maxLength={40}
          aria-invalid={message ? true : undefined}
          aria-describedby={message ? "coupon-error" : undefined}
          className="field min-w-0 flex-1 uppercase placeholder:normal-case"
        />
        <button
          type="submit"
          disabled={busy || !code.trim()}
          className="btn-secondary min-h-11 shrink-0"
        >
          {busy ? t("checkout.coupon.checking") : t("checkout.coupon.apply")}
        </button>
      </div>
      {message && (
        <p id="coupon-error" role="alert" className="text-sm text-red-700">
          {message}
        </p>
      )}
    </form>
  );
}
