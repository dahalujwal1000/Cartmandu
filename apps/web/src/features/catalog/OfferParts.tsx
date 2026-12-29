import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { DeliveryEstimate, Offer } from "../../api/client";
import { formatNpr } from "../../lib/money";

type Terms = Pick<DeliveryEstimate, "days_min" | "days_max" | "fee_paisa" | "cod_available">;

export function EstimateText({ estimate }: { estimate: Terms }) {
  const { t, i18n } = useTranslation();
  return (
    <>
      {t("catalog.deliveryDays", { min: estimate.days_min, max: estimate.days_max })}
      {" · "}
      {estimate.fee_paisa > 0
        ? t("catalog.deliveryFee", { fee: formatNpr(estimate.fee_paisa, i18n.language) })
        : t("catalog.freeDelivery")}
      {" · "}
      {estimate.cod_available ? t("catalog.cod") : t("delivery.noCod")}
    </>
  );
}

/** What delivery to the chosen district is like, as far as the shop has said. */
export interface DeliveryWords {
  district: string;
  estimate: DeliveryEstimate | undefined;
  /** The shop was asked and could not say. */
  failed: boolean;
}

/** Never the seller's own days, fee or cash under the name of another district. */
export function DeliveryTerms({ offer, delivery }: { offer: Offer; delivery: DeliveryWords }) {
  const { t } = useTranslation();
  if (delivery.estimate) return <EstimateText estimate={delivery.estimate} />;
  if (delivery.district)
    return t(delivery.failed ? "delivery.termsMissing" : "delivery.checkingTerms");
  const near = { min: offer.delivery_days_min, max: offer.delivery_days_max };
  return `${t("delivery.daysNear", near)} · ${t(offer.cod_available ? "catalog.cod" : "delivery.noCod")}`;
}

/** The seller's name, linking to their shop page when it has one (M5). */
export function ShopLink({ offer, className = "" }: { offer: Offer; className?: string }) {
  if (!offer.seller_slug) return <span className={className}>{offer.seller_name}</span>;
  return (
    <Link
      to={`/shops/${offer.seller_slug}`}
      className={`${className} underline decoration-stone-300 underline-offset-4 hover:text-brand-800 hover:decoration-brand-600`}
    >
      {offer.seller_name}
    </Link>
  );
}
