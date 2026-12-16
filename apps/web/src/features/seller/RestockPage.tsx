import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { RestockItem } from "../../api/client";
import { EmptyState, PageHeader } from "../../components/Panel";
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
      <PageHeader
        title={t("seller.restock.title")}
        lead={
          page && t("seller.restock.intro", { days: page.horizon_days, lead: page.lead_time_days })
        }
      />
      {restock.isPending ? (
        <div aria-busy="true" className="h-56 animate-pulse rounded-xl bg-stone-200">
          <p className="sr-only">{t("common.loading")}</p>
        </div>
      ) : restock.isError ? (
        <p role="alert" className="text-red-700">
          {t(sellerErrorKey(restock.error))}
        </p>
      ) : page && page.items.length === 0 ? (
        <EmptyState
          title={t("seller.restock.empty")}
          action={
            <Link to="/seller/products" className="btn-secondary">
              {t("seller.tabs.products")}
            </Link>
          }
        />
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
          <ul className="surface divide-y divide-stone-100 overflow-hidden">
            {page.items.map((item) => (
              <Row key={item.offer_id} item={item} days={page.horizon_days} />
            ))}
          </ul>
          <p className="max-w-[78ch] text-xs leading-relaxed text-pretty text-stone-500">
            {t("seller.restock.note")}
          </p>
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
    // Listings to restock sit on a navy wash with how many to order; the rest stay plain.
    <li
      className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3.5 sm:px-5 ${
        item.restock_needed ? "bg-brand-50/70" : ""
      }`}
    >
      <div className="min-w-0 flex-1 basis-72 space-y-0.5">
        <Link
          to={`/products/${item.product_slug}`}
          lang="en"
          className="font-semibold text-stone-900 hover:text-brand-800 hover:underline"
        >
          {item.name_en}
        </Link>
        <p className="text-sm text-stone-600">{facts.join(" · ")}</p>
        {item.stale && (
          <p className="text-sm text-pretty text-stone-600">{t("seller.restock.stale")}</p>
        )}
        {item.forecast_units === null && (
          <p className="text-sm text-pretty text-stone-600">{t("seller.restock.noForecast")}</p>
        )}
      </div>
      {item.restock_needed && (
        <span className="money rounded-full bg-brand-700 px-3 py-1 text-sm font-semibold text-white">
          {t("seller.restock.order", { count: item.suggested_quantity })}
        </span>
      )}
    </li>
  );
}
