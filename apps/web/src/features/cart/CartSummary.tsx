import { useId } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { Cart } from "../../api/client";
import { formatNpr } from "../../lib/money";
import { DistrictSelect } from "../checkout/DistrictSelect";
import type { CartDelivery } from "./parcels";
import { tickedItems } from "./ticked";

/** Where it goes, what it costs there, and the way to the checkout. */
export function CartSummary({ cart, delivery }: { cart: Cart; delivery: CartDelivery }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { district } = delivery;
  const fee = delivery.fee ?? cart.delivery_fee_paisa;
  const noneTicked = tickedItems(cart).length === 0;

  return (
    <aside aria-labelledby="summary-heading" className="surface space-y-3 p-5 lg:sticky lg:top-24">
      <h2 id="summary-heading" className="scroll-mt-28 text-lg font-semibold">
        {t("cart.summary")}
      </h2>
      <DeliverTo delivery={delivery} noneTicked={noneTicked} />
      <dl className="space-y-1.5 text-sm [&_dd]:money">
        <div className="flex justify-between">
          <dt>{t("cart.subtotal")}</dt>
          <dd>{formatNpr(cart.subtotal_paisa, lang)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt>{district ? t("cart.deliveryIn", { district }) : t("cart.delivery")}</dt>
          <Amount paisa={fee} known={delivery.fee != null} />
        </div>
        <div className="flex justify-between border-t border-stone-200 pt-2.5 text-lg font-semibold">
          <dt>{t("shopUI.estimated")}</dt>
          <Amount paisa={cart.subtotal_paisa + fee} known={delivery.fee != null} />
        </div>
      </dl>
      <p className="text-sm text-stone-600">
        {t(district ? "cart.addressDecides" : "cart.deliveryNote")}
      </p>
      {cart.can_checkout ? (
        <div className="page-actions">
          <Link to="/checkout" className="btn-primary w-full gap-2">
            {t("cart.checkout")}{" "}
            {delivery.fee != null && (
              <span aria-hidden="true" className="md:hidden">
                · {formatNpr(cart.subtotal_paisa + fee, lang)}
              </span>
            )}
          </Link>
        </div>
      ) : (
        <p role="status" className="rounded-lg bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
          {t(noneTicked ? "cart.tickOne" : "cart.fixIssues")}
        </p>
      )}
    </aside>
  );
}

/** Pale, and not read out, while the fee for the chosen district isn't known. */
function Amount({ paisa, known }: { paisa: number; known: boolean }) {
  const { i18n } = useTranslation();
  return (
    <dd aria-hidden={!known || undefined} className={known ? undefined : "opacity-40"}>
      {formatNpr(paisa, i18n.language)}
    </dd>
  );
}

function DeliverTo({ delivery, noneTicked }: { delivery: CartDelivery; noneTicked: boolean }) {
  const { t } = useTranslation();
  const id = useId();
  const { district, parcels, failed } = delivery;
  const cash = parcels && [...parcels.values()].every((parcel) => parcel.cod_available);
  const says = !district
    ? t("cart.chooseForTerms")
    : noneTicked
      ? null
      : cash != null
        ? t(cash ? "catalog.cod" : "delivery.noCod")
        : t(failed ? "delivery.termsMissing" : "delivery.checkingTerms");
  return (
    <div className="space-y-1 border-b border-stone-200 pb-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={id} className="font-medium text-stone-800">
          {t("delivery.deliverTo")}
        </label>
        <DistrictSelect
          id={id}
          value={district}
          onChange={(event) => delivery.setDistrict(event.target.value)}
          placeholder={t("delivery.chooseDistrict")}
          className="field min-w-0 flex-1 text-sm"
        />
      </div>
      <p aria-live="polite" className="text-stone-700 empty:hidden">
        {says}
      </p>
      {district && !noneTicked && cash == null && failed && (
        <button
          type="button"
          onClick={delivery.askAgain}
          className="inline-flex min-h-11 items-center font-semibold text-brand-700 underline underline-offset-4"
        >
          {t("catalog.retry")}
        </button>
      )}
    </div>
  );
}
