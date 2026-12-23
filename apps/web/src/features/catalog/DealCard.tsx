import { useTranslation } from "react-i18next";
import type { DealItem } from "../../api/client";
import { formatNpr, formatNumber } from "../../lib/money";
import { ProductCard } from "./ProductCard";

export function DealCard({ deal }: { deal: DealItem }) {
  const { t, i18n } = useTranslation();
  return (
    <ProductCard
      product={deal.product}
      promotion={{
        offerId: deal.offer_id,
        price: deal.price_paisa + deal.delivery_fee_paisa,
        usual: deal.usual_price_paisa + deal.delivery_fee_paisa,
        percent: deal.drop_percent,
        badge: (
          <>
            {/* The saving in rupees: every deal is at least 10% off, so a percentage alone
                says little. */}
            <span aria-hidden="true">
              {t("deals.save", {
                amount: formatNpr(deal.usual_price_paisa - deal.price_paisa, i18n.language),
              })}
            </span>
            <span className="sr-only">
              {t("deals.drop", { percent: formatNumber(deal.drop_percent, i18n.language) })}
            </span>
          </>
        ),
        seller: deal.seller_name,
      }}
    />
  );
}
