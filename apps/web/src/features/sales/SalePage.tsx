import { useTranslation } from "react-i18next";
import { useParams } from "react-router-dom";

import { ApiError, type SaleItem } from "../../api/client";
import { formatNpr, formatNumber } from "../../lib/money";
import { cartErrorKey } from "../cart/errors";
import { ProductCard } from "../catalog/ProductCard";
import { saleName, useSale } from "./api";
import { Countdown } from "./Countdown";

const GRID = "grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 sm:gap-x-6 lg:grid-cols-4";

/** One festival sale (N9): its countdown and every offer at its sale price. */
export function SalePage() {
  const { t, i18n } = useTranslation();
  const { slug = "" } = useParams();
  const sale = useSale(slug);

  if (sale.isPending) {
    return (
      <div
        aria-busy="true"
        className="mx-auto h-60 max-w-[1180px] animate-pulse rounded-xl bg-stone-200"
      >
        <p className="sr-only">{t("common.loading")}</p>
      </div>
    );
  }
  if (sale.isError) {
    const missing = sale.error instanceof ApiError && sale.error.problem.status === 404;
    return (
      <p role="alert" className="surface mx-auto max-w-[1180px] p-6 text-stone-700">
        {missing ? t("sale.notFound") : t(cartErrorKey(sale.error))}
      </p>
    );
  }

  const { event, items } = sale.data;
  return (
    <div className="mx-auto max-w-[1180px] space-y-6">
      <div className="space-y-1">
        <h1 className="text-[1.85rem] leading-tight font-bold sm:text-4xl">
          {saleName(event, i18n.language)}
        </h1>
        {event.status === "ended" ? (
          <p className="text-stone-700">{t("sale.ended")}</p>
        ) : (
          <p className="flex flex-wrap items-baseline gap-x-2 text-stone-700">
            <span>{t(event.status === "running" ? "sale.endsIn" : "sale.startsIn")}</span>
            <Countdown
              to={event.status === "running" ? event.ends_at : event.starts_at}
              className="font-display text-xl font-semibold text-stone-900"
            />
          </p>
        )}
        {event.status === "upcoming" && <p className="text-stone-600">{t("sale.upcomingNote")}</p>}
      </div>
      {items.length === 0 ? (
        <p className="surface px-6 py-10 text-center text-stone-600">{t("sale.empty")}</p>
      ) : (
        <ul className={GRID}>
          {items.map((item) => (
            <ProductCard
              key={item.offer_id}
              product={item.product}
              footer={<SaleNote item={item} />}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function SaleNote({ item }: { item: SaleItem }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const off = Math.floor(
    ((item.regular_price_paisa - item.sale_price_paisa) * 100) / item.regular_price_paisa,
  );
  return (
    <div className="space-y-0.5 text-[0.8125rem]">
      <p className="font-semibold text-juniper-700">
        {t("sale.off", { percent: formatNumber(off, lang) })}
      </p>
      <p className="text-stone-600">
        {t("sale.was", {
          price: formatNpr(item.sale_price_paisa, lang),
          seller: item.seller_name,
          usual: formatNpr(item.regular_price_paisa, lang),
        })}
      </p>
      <p className="text-stone-600">
        {t("sale.unitsLeft", { count: item.units_left, n: formatNumber(item.units_left, lang) })}
      </p>
    </div>
  );
}
