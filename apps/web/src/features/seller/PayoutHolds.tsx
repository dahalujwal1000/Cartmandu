import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { SellerPayouts } from "../../api/client";
import { formatDay } from "../../lib/dates";
import { formatNpr } from "../../lib/money";

const PART = "space-y-1 py-4 sm:py-5";

/** Money that is not the seller's to take yet, in brass as everywhere Cartmandu holds some:
 *  earned but still returnable, and paid for but not delivered. */
export function PayoutHolds({ payouts }: { payouts: SellerPayouts }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;

  return (
    <dl className="divide-y divide-brass-200 rounded-xl bg-brass-50 px-4 text-brass-900 sm:px-5">
      <div className={PART}>
        <dt className="font-medium">{t("seller.payouts.onHold")}</dt>
        <dd className="money text-2xl font-bold">{formatNpr(payouts.on_hold_paisa, lang)}</dd>
        <dd className="text-sm text-pretty">
          {t(payouts.holds.length ? "seller.payouts.onHoldBody" : "seller.payouts.nothingOnHold")}
        </dd>
        {payouts.holds.length > 0 && (
          <dd>
            <ul aria-label={t("seller.payouts.whenReady")} className="pt-1 text-sm">
              {payouts.holds.map((hold) => (
                <HoldRow key={hold.day ?? "undecided"} hold={hold} />
              ))}
            </ul>
          </dd>
        )}
      </div>
      <div className={PART}>
        <dt className="font-medium">{t("seller.payouts.held")}</dt>
        <dd className="money text-2xl font-bold">{formatNpr(payouts.held_paisa, lang)}</dd>
        <dd className="text-sm text-pretty">{t("seller.payouts.heldBody")}</dd>
      </div>
    </dl>
  );
}

function HoldRow({ hold }: { hold: SellerPayouts["holds"][number] }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;

  return (
    <li className="flex items-baseline justify-between gap-3 py-1.5">
      <span className="flex min-w-0 flex-wrap gap-x-2">
        {hold.day ? (
          <span className="font-semibold">{formatDay(hold.day, lang)}</span>
        ) : (
          <Link to="/seller/returns" className="font-semibold underline underline-offset-2">
            {t("seller.payouts.undecided")}
          </Link>
        )}
        <span>{t("seller.payouts.orderCount", { count: hold.orders })}</span>
      </span>
      <span className="money shrink-0 font-semibold">{formatNpr(hold.paisa, lang)}</span>
    </li>
  );
}
