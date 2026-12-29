import { useId } from "react";
import { useTranslation } from "react-i18next";

import { formatNpr, formatNumber } from "../../lib/money";

export const GIFT_MESSAGE_MAX = 200;

export type GiftState = { gift: boolean; message: string };

/** "This is a gift" at checkout (Nepal roadmap N4). The delivery code already goes to the
 * address's phone, which for a gift is the recipient's, so the copy says so. */
export function GiftOption({
  value,
  onChange,
  codTotal,
  atCounter,
}: {
  value: GiftState;
  onChange: (next: GiftState) => void;
  /** Cash the recipient pays when the buyer chose cash on delivery; else null. */
  codTotal: number | null;
  /** The recipient collects it, and no rider comes. */
  atCounter: boolean;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const ids = { message: useId(), count: useId(), note: useId() };
  return (
    <fieldset className="space-y-3 border-t border-stone-200 pt-4">
      <legend className="sr-only">{t("checkout.gift.legend")}</legend>
      <label className="flex min-h-11 items-center gap-3 font-medium">
        <input
          type="checkbox"
          checked={value.gift}
          onChange={(e) => onChange({ ...value, gift: e.target.checked })}
          className="size-5 accent-brand-700"
        />
        {t("checkout.gift.toggle")}
      </label>
      {value.gift && (
        <div className="space-y-2">
          <label htmlFor={ids.message} className="block text-sm font-medium">
            {t("checkout.gift.message")}
          </label>
          <textarea
            id={ids.message}
            value={value.message}
            onChange={(e) => onChange({ ...value, message: e.target.value })}
            maxLength={GIFT_MESSAGE_MAX}
            rows={3}
            aria-describedby={`${ids.count} ${ids.note}`}
            placeholder={t("checkout.gift.placeholder")}
            className="field w-full resize-y"
          />
          <p id={ids.count} className="money text-right text-xs text-stone-600">
            {t("checkout.gift.count", {
              count: formatNumber(value.message.length, lang),
              max: formatNumber(GIFT_MESSAGE_MAX, lang),
            })}
          </p>
          <div id={ids.note} className="space-y-1 text-sm text-stone-700">
            <p>{t(atCounter ? "checkout.gift.codePickup" : "checkout.gift.code")}</p>
            <p>{t("checkout.gift.slip")}</p>
            {codTotal != null && (
              <p className="font-medium text-amber-800">
                {t(atCounter ? "checkout.gift.codPickup" : "checkout.gift.cod", {
                  amount: formatNpr(codTotal, lang),
                })}
              </p>
            )}
          </div>
        </div>
      )}
    </fieldset>
  );
}
