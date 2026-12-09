import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { SellerDashboard } from "../../api/client";
import { formatNpr, formatNumber } from "../../lib/money";
import { useCurrentUser } from "../auth/api";
import { useSellerDashboard } from "./api";
import { sellerErrorKey } from "./errors";
import { SalesChart } from "./SalesChart";
import { StockNote } from "./StockNote";

const SECTION = "surface space-y-3 p-4 sm:p-5";
const SECTION_TITLE = "text-lg font-semibold text-stone-900";

/** What a seller checks first: orders waiting on them, 30 days of sales, best sellers, low stock. */
export function SellerDashboardPage() {
  const { t } = useTranslation();
  const { data: user } = useCurrentUser();
  const dashboard = useSellerDashboard();

  return (
    <div className="space-y-5">
      <h1 className="text-[1.85rem] leading-tight font-semibold sm:text-4xl">
        {user?.seller_profile?.business_name ?? t("seller.overview.title")}
      </h1>
      {dashboard.isPending ? (
        <div aria-busy="true" className="grid gap-5 lg:grid-cols-2">
          <p className="sr-only">{t("common.loading")}</p>
          <div className="h-48 animate-pulse rounded-xl bg-stone-200" />
          <div className="h-48 animate-pulse rounded-xl bg-stone-200" />
        </div>
      ) : dashboard.isError ? (
        <p role="alert" className="text-red-700">
          {t(sellerErrorKey(dashboard.error))}
        </p>
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-2">
          <NeedsYou orders={dashboard.data.orders} />
          <Sales dashboard={dashboard.data} />
          <BestSellers items={dashboard.data.top_products} />
          <LowStock dashboard={dashboard.data} />
        </div>
      )}
    </div>
  );
}

function NeedsYou({ orders }: { orders: SellerDashboard["orders"] }) {
  const { t, i18n } = useTranslation();
  const actions = [
    { label: "seller.overview.toShip", count: orders.to_ship },
    { label: "seller.overview.failed", count: orders.failed_delivery },
    { label: "seller.overview.returns", count: orders.returns_and_disputes },
  ].filter((row) => row.count > 0);
  const waiting = [
    { label: "seller.overview.onTheWay", count: orders.on_the_way },
    { label: "seller.overview.awaitingPayment", count: orders.awaiting_payment },
  ];

  return (
    <section aria-labelledby="needs-you" className={SECTION}>
      <h2 id="needs-you" className={SECTION_TITLE}>
        {t("seller.overview.needsYou")}
      </h2>
      {actions.length === 0 && <p className="text-stone-700">{t("seller.overview.allClear")}</p>}
      <ul className="divide-y divide-stone-100">
        {actions.map((row) => (
          <li key={row.label} className="flex min-h-11 items-center justify-between gap-3 py-1.5">
            <span className="font-medium text-stone-900">{t(row.label)}</span>
            <span className="money inline-flex min-w-8 justify-center rounded-full bg-brand-700 px-2.5 py-0.5 text-sm font-semibold text-white">
              {formatNumber(row.count, i18n.language)}
            </span>
          </li>
        ))}
        {waiting.map((row) => (
          <li key={row.label} className="flex min-h-11 items-center justify-between gap-3 py-1.5">
            <span className="text-stone-600">{t(row.label)}</span>
            <span className="money px-2.5 text-sm font-semibold text-stone-700">
              {formatNumber(row.count, i18n.language)}
            </span>
          </li>
        ))}
      </ul>
      <Link to="/seller/orders" className="btn-secondary max-sm:w-full">
        {t("seller.overview.viewOrders")}
      </Link>
    </section>
  );
}

function Sales({ dashboard }: { dashboard: SellerDashboard }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;

  return (
    <section aria-labelledby="sales" className={SECTION}>
      <h2 id="sales" className={SECTION_TITLE}>
        {t("seller.overview.sales")}
      </h2>
      {dashboard.sales_orders > 0 ? (
        <>
          <p className="font-display text-xl font-semibold text-stone-900">
            {t("seller.overview.salesSummary", {
              count: dashboard.sales_orders,
              amount: formatNpr(dashboard.sales_gross_paisa, lang),
            })}
          </p>
          <SalesChart days={dashboard.sales} />
        </>
      ) : (
        <p className="text-stone-700">{t("seller.overview.noSales")}</p>
      )}
      <p className="text-xs text-pretty text-stone-500">{t("seller.overview.salesNote")}</p>
    </section>
  );
}

function BestSellers({ items }: { items: SellerDashboard["top_products"] }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;

  return (
    <section aria-labelledby="best-sellers" className={SECTION}>
      <h2 id="best-sellers" className={SECTION_TITLE}>
        {t("seller.overview.bestSellers")}
      </h2>
      {items.length === 0 ? (
        <p className="text-stone-600">{t("seller.overview.noBestSellers")}</p>
      ) : (
        <ol className="divide-y divide-stone-100">
          {items.map((item) => (
            <li
              key={item.product_slug}
              className="flex items-baseline justify-between gap-3 py-2.5"
            >
              <span className="min-w-0">
                <Link
                  to={`/products/${item.product_slug}`}
                  lang="en"
                  className="font-medium text-stone-900 hover:text-brand-700 hover:underline"
                >
                  {item.name_en}
                </Link>
                <span className="block text-sm text-stone-600">
                  {t("seller.overview.sold", { count: item.units })}
                </span>
              </span>
              <span className="money font-semibold text-stone-800">
                {formatNpr(item.gross_paisa, lang)}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function LowStock({ dashboard }: { dashboard: SellerDashboard }) {
  const { t } = useTranslation();
  const { low_stock: items, listings } = dashboard;

  return (
    <section aria-labelledby="low-stock" className={SECTION}>
      <h2 id="low-stock" className={SECTION_TITLE}>
        {t("seller.overview.lowStock")}
      </h2>
      {items.length === 0 ? (
        <p className="text-stone-600">{t("seller.overview.noLowStock")}</p>
      ) : (
        <ul className="divide-y divide-stone-100">
          {items.map((item) => (
            <li key={item.offer_id} className="flex items-baseline justify-between gap-3 py-2.5">
              <span lang="en" className="min-w-0 font-medium text-stone-900">
                {item.name_en}
              </span>
              <StockNote stock={item.stock} low={item.low_stock} />
            </li>
          ))}
        </ul>
      )}
      <p className="text-sm text-stone-600">
        {t("seller.overview.listingsCount", { count: listings.all })}
        {listings.hidden > 0 && (
          <> · {t("seller.overview.hiddenCount", { count: listings.hidden })}</>
        )}
      </p>
      {dashboard.restock_alerts > 0 && (
        <p className="rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-900">
          <Link to="/seller/restock" className="font-semibold underline">
            {t("seller.overview.restockAlerts", { count: dashboard.restock_alerts })}
          </Link>
        </p>
      )}
      {listings.low_stock > 0 && (
        <Link to="/seller/products?view=low_stock" className="btn-secondary max-sm:w-full">
          {t("seller.overview.updateStock")}
        </Link>
      )}
    </section>
  );
}
