import { useTranslation } from "react-i18next";

import { useOrders } from "./api";
import { CopyNumber } from "./CopyNumber";
import { handover } from "./handover";

const ONLINE = ["esewa", "khalti", "fonepay", "connectips"];

/** The order is in. The buyer learns about the code now, not when it is already asked for, and gets
 * the number of each parcel: with the number of the whole purchase nothing can be found. */
export function Placed({ checkout, method }: { checkout: string; method: string }) {
  const { t } = useTranslation();
  const orders = useOrders(true);
  const placed = (orders.data?.pages.flatMap((page) => page.items) ?? [])
    .filter((order) => order.number.startsWith(`${checkout}-`))
    .sort((a, b) => a.number.localeCompare(b.number, "en", { numeric: true }));
  const how = handover(placed[0] ?? {});
  // Whether it is collected comes with the list. Until then the words only keep their place.
  const known = orders.isPending ? "invisible" : "";

  return (
    <div role="status" className="overflow-hidden rounded-2xl bg-brand-900 text-white">
      <div className="px-5 py-5 sm:px-7 sm:py-6">
        <p className="font-display text-2xl font-semibold text-balance">{t("orders.placed")}</p>
        {method === "cod" && (
          <p className={`mt-1 text-brand-100 ${known}`}>{t("orders.placedCod", how)}</p>
        )}
        {ONLINE.includes(method) && (
          <p className="mt-1 text-brand-100">
            {t("orders.placedPaid", { method: t(`checkout.payment.${method}`) })}
          </p>
        )}
        {placed.length > 0 && (
          <div className="mt-3">
            <p className="text-sm text-brand-100">
              {t("orders.numbers", { count: placed.length })}
            </p>
            <ul>
              {placed.map((order) => (
                <li key={order.id}>
                  <CopyNumber number={order.number} />
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <p
        className={`border-t border-brand-800 bg-brand-950/40 px-5 py-3.5 text-sm text-pretty text-brass-100 sm:px-7 ${known}`}
      >
        {t("orders.codeComing", how)}
      </p>
    </div>
  );
}
