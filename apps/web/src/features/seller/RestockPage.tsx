import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { RestockItem } from "../../api/client";
import { formatDateTime } from "../../lib/dates";
import { formatNumber } from "../../lib/money";
import { useRestock } from "./api";
import { sellerErrorKey } from "./errors";

/** Forecast demand per listing and what to restock now (R26, ADR 0020). */
export function RestockPage() {
  const { t, i18n } = useTranslation();
  const restock = useRestock();
  const page = restock.data;

  return (
    <div className="space-y-5">
      <h1 className="text-[1.85rem] leading-tight font-semibold sm:text-4xl">
        {t("seller.restock.title")}
      </h1>
      {page && (
        <p className="max-w-[65ch] text-pretty text-stone-700">
          {t("seller.restock.intro", { days: page.horizon_days, lead: page.lead_time_days })}
        </p>
      )}
      {restock.isPending ? (
        <div aria-busy="true" className="h-56 animate-pulse rounded-xl bg-stone-200">
          <p className="sr-only">{t("common.loading")}</p>
        </div>
      ) : restock.isError ? (
        <p role="alert" className="text-red-700">
          {t(sellerErrorKey(restock.error))}
        </p>
      ) : page && page.items.length === 0 ? (
        <p className="surface px-6 py-10 text-center text-stone-600">{t("seller.restock.empty")}</p>
      ) : page ? (
        <>
          <p role="status" className="text-sm text-stone-600">
            {page.last_run
              ? t("seller.restock.lastRun", {
                  at: formatDateTime(page.last_run, i18n.language),
                })
              : t("seller.restock.notYet")}
            {page.alerts > 0 && (
              <>
                {" · "}
                <span className="font-semibold text-stone-900">
                  {t("seller.restock.alerts", { count: page.alerts })}
                </span>
              </>
            )}
          </p>
          <ul className="space-y-3">
            {page.items.map((item) => (
              <Row key={item.offer_id} item={item} days={page.horizon_days} />
            ))}
          </ul>
          <p className="text-sm text-pretty text-stone-600">{t("seller.restock.note")}</p>
        </>
      ) : null}
    </div>
  );
}

function Row({ item, days }: { item: RestockItem; days: number }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const facts = [
    t("seller.restock.inStock", { count: item.stock }),
    t("seller.restock.soldWeek", { count: item.sold_last_7_days }),
    item.forecast_units !== null
      ? t("seller.restock.forecast", {
          units: formatNumber(Math.round(item.forecast_units), lang),
          days,
        })
      : null,
    item.days_of_cover !== null
      ? t("seller.restock.cover", { count: Math.floor(item.days_of_cover) })
      : null,
  ].filter(Boolean);

  return (
    <li
      className={`surface space-y-2 p-4 sm:p-5 ${item.restock_needed ? "border-l-4 border-l-brand-700" : ""}`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <Link
          to={`/products/${item.product_slug}`}
          lang="en"
          className="min-w-0 font-semibold text-stone-900 hover:text-brand-800"
        >
          {item.name_en}
        </Link>
        {item.restock_needed && (
          <span className="rounded-full bg-brand-700 px-3 py-1 text-sm font-semibold text-white">
            {t("seller.restock.order", { count: item.suggested_quantity })}
          </span>
        )}
      </div>
      <p className="text-sm text-stone-700">{facts.join(" · ")}</p>
      {item.stale && (
        <p className="text-sm text-pretty text-stone-600">{t("seller.restock.stale")}</p>
      )}
      {item.forecast_units === null && (
        <p className="text-sm text-pretty text-stone-600">{t("seller.restock.noForecast")}</p>
      )}
    </li>
  );
}
