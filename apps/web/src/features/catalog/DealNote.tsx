import { useTranslation } from "react-i18next";

import type { DealItem } from "../../api/client";
import { formatNpr, formatNumber } from "../../lib/money";

/** Under a deal's card (N8): the drop against the offer's own usual price, never the MRP. */
export function DealNote({ deal }: { deal: DealItem }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  return (
    <div className="space-y-0.5 text-[0.8125rem]">
      <p className="font-semibold text-juniper-700">
        {t("deals.drop", { percent: formatNumber(deal.drop_percent, lang) })}
      </p>
      <p className="text-stone-600">
        {t("deals.was", {
          price: formatNpr(deal.price_paisa, lang),
          seller: deal.seller_name,
          usual: formatNpr(deal.usual_price_paisa, lang),
        })}
      </p>
    </div>
  );
}
