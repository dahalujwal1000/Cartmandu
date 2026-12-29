import { useTranslation } from "react-i18next";

import type { CheckoutQuote } from "../../api/client";
import { OptionText } from "../../components/OptionText";
import { formatDay } from "../../lib/dates";
import { formatNpr, formatNumber } from "../../lib/money";
import { productName } from "../../lib/productName";

/** What each seller sends, and when it is there. */
export function Shipments({ quote }: { quote: CheckoutQuote }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  return (
    <ol className="divide-y divide-stone-200 border-y border-stone-200">
      {quote.shipments.map((shipment, index) => (
        <li key={shipment.seller_id} className="py-3.5">
          <p className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="font-medium">
              {t("checkout.shipment", { n: index + 1, seller: shipment.seller_name })}
            </span>
            <span className="text-sm font-medium text-juniper-700">
              {shipment.earliest_date === shipment.latest_date
                ? t("checkout.arrivesOn", {
                    date: formatDay(shipment.earliest_date, lang, { bs: true }),
                  })
                : t("checkout.arrivesBetween", {
                    from: formatDay(shipment.earliest_date, lang, { bs: true }),
                    to: formatDay(shipment.latest_date, lang, { bs: true }),
                  })}
            </span>
          </p>
          <ul className="mt-2 space-y-1 text-sm text-stone-700">
            {shipment.items.map((item) => (
              <li key={item.id} className="flex justify-between gap-3">
                <span>
                  {productName(item, lang)} × {formatNumber(item.quantity, lang)}
                  <OptionText
                    attributes={item.variant_attributes}
                    className="block font-medium text-stone-800"
                  />
                </span>
                <span className="money">{formatNpr(item.line_total_paisa, lang)}</span>
              </li>
            ))}
            <li className="flex justify-between gap-3 text-stone-600">
              <span>{t("checkout.deliveryFrom", { district: shipment.ships_from_district })}</span>
              <span>
                {shipment.delivery_fee_paisa > 0
                  ? formatNpr(shipment.delivery_fee_paisa, lang)
                  : t("cart.freeDelivery")}
              </span>
            </li>
          </ul>
        </li>
      ))}
    </ol>
  );
}
