import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { SellerDashboard } from "../../api/client";
import { PageHeader } from "../../components/Panel";
import { formatNpr, formatNumber } from "../../lib/money";
import { useCurrentUser } from "../auth/api";
import { useSellerDashboard } from "./api";
import { sellerErrorKey } from "./errors";
import { SalesChart } from "./SalesChart";
import { StockNote } from "./StockNote";

const SECTION = "surface space-y-3 p-4 sm:p-5";

/** What a seller checks first: orders waiting on them, then 30 days of sales, best sellers and
 *  stock. The work comes first, as one strip; the reports sit in two columns under it. */
export function SellerDashboardPage() {
  const { t } = useTranslation();
  const { data: user } = useCurrentUser();
  const dashboard = useSellerDashboard();
  const listings = dashboard.data?.listings;

  return (
    <div className="space-y-5">
      <PageHeader
        title={user?.seller_profile?.business_name ?? t("seller.overview.title")}
        lead={
          listings && (
            <>
              {t("seller.overview.listingsCount", { count: listings.all })}
              {listings.hidden > 0 && (
                <> · {t("seller.overview.hiddenCount", { count: listings.hidden })}</>
              )}
            </>
          )
        }
        actions={
          <>
            <Link to="/seller/products/new" className="btn-primary">
              {t("seller.products.add")}
            </Link>
            <Link to="/seller/orders" className="btn-secondary">
              {t("seller.overview.viewOrders")}
            </Link>
          </>
        }
      />
      {dashboard.isPending ? (
        <div aria-busy="true" className="space-y-5">
          <p className="sr-only">{t("common.loading")}</p>
          <div className="h-28 animate-pulse rounded-xl bg-stone-200" />
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
            <div className="h-56 animate-pulse rounded-xl bg-stone-200" />
            <div className="h-56 animate-pulse rounded-xl bg-stone-200" />
          </div>
        </div>
      ) : dashboard.isError ? (
        <p role="alert" className="text-red-700">
          {t(sellerErrorKey(dashboard.error))}
        </p>
      ) : (
        <>
          <NeedsYou orders={dashboard.data.orders} />
          {/* Two columns that stack on their own, so a short card never leaves a hole. */}
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
            <div className="space-y-5">
              <Sales dashboard={dashboard.data} />
              <BestSellers items={dashboard.data.top_products} />
            </div>
            <LowStock dashboard={dashboard.data} />
          </div>
        </>
      )}
    </div>
  );
}

/**
 * The work strip: what needs the seller now (to ship, failed deliveries, returns), then what is
 * moving without them (on the way, waiting for payment). Each figure opens the list behind it.
 */
function NeedsYou({ orders }: { orders: SellerDashboard["orders"] }) {
  const { t, i18n } = useTranslation();
  const actions = [
    { label: "seller.overview.toShip", count: orders.to_ship, to: "/seller/orders", always: true },
    { label: "seller.overview.failed", count: orders.failed_delivery, to: "/seller/orders" },
    {
      label: "seller.overview.returns",
      count: orders.returns_and_disputes,
      to: "/seller/returns",
    },
  ].filter((cell) => cell.count > 0 || cell.always);
  const waiting = [
    { label: "seller.overview.onTheWay", count: orders.on_the_way, to: "/seller/orders" },
    {
      label: "seller.overview.awaitingPayment",
      count: orders.awaiting_payment,
      to: "/seller/orders",
    },
  ];
  const clear = actions.every((cell) => cell.count === 0);

  return (
    <section aria-labelledby="needs-you" className="surface overflow-hidden">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 pt-4 sm:px-5">
        <h2 id="needs-you" className="panel-title">
          {t("seller.overview.needsYou")}
        </h2>
        {clear && <p className="text-sm text-stone-600">{t("seller.overview.allClear")}</p>}
      </div>
      <ul className="mt-3 border-t border-stone-100 lg:grid lg:auto-cols-fr lg:grid-flow-col">
        {[...actions, ...waiting].map((cell) => {
          const urgent = actions.includes(cell) && cell.count > 0;
          return (
            <li
              key={cell.label}
              className="border-stone-100 max-lg:border-b max-lg:last:border-b-0 lg:border-l lg:first:border-l-0"
            >
              <Link
                to={cell.to}
                className="group flex min-h-12 items-center justify-between gap-3 px-4 py-2.5 transition-colors duration-150 hover:bg-stone-50 sm:px-5 lg:h-full lg:flex-col-reverse lg:items-start lg:justify-end lg:gap-1 lg:py-4"
              >
                <span
                  className={`text-[0.9375rem] leading-snug ${urgent ? "font-medium text-stone-900" : "text-stone-600"} group-hover:text-stone-900`}
                >
                  {t(cell.label)}
                </span>
                <span
                  className={`money text-xl leading-none font-semibold lg:text-[1.75rem] ${
                    urgent ? "text-brand-700" : "text-stone-800"
                  }`}
                >
                  {formatNumber(cell.count, i18n.language)}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Sales({ dashboard }: { dashboard: SellerDashboard }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;

  return (
    <section aria-labelledby="sales" className={SECTION}>
      <h2 id="sales" className="panel-title">
        {t("seller.overview.sales")}
      </h2>
      {dashboard.sales_orders > 0 ? (
        <>
          <p className="text-[1.0625rem] font-semibold text-stone-900">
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
      <p className="text-xs leading-relaxed text-pretty text-stone-500">
        {t("seller.overview.salesNote")}
      </p>
    </section>
  );
}

function BestSellers({ items }: { items: SellerDashboard["top_products"] }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;

  return (
    <section aria-labelledby="best-sellers" className={SECTION}>
      <h2 id="best-sellers" className="panel-title">
        {t("seller.overview.bestSellers")}
      </h2>
      {items.length === 0 ? (
        <p className="text-stone-600">{t("seller.overview.noBestSellers")}</p>
      ) : (
        <ol className="divide-y divide-stone-100">
          {items.map((item, index) => (
            <li key={item.product_slug} className="flex items-center gap-3 py-2.5">
              <span className="money w-5 shrink-0 text-sm font-semibold text-stone-500">
                {formatNumber(index + 1, lang)}
              </span>
              <span className="min-w-0 flex-1">
                <Link
                  to={`/products/${item.product_slug}`}
                  lang="en"
                  className="line-clamp-1 font-medium text-stone-900 hover:text-brand-700 hover:underline"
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
      <h2 id="low-stock" className="panel-title">
        {t("seller.overview.lowStock")}
      </h2>
      {items.length === 0 ? (
        <p className="text-stone-600">{t("seller.overview.noLowStock")}</p>
      ) : (
        <ul className="divide-y divide-stone-100">
          {items.map((item) => (
            <li key={item.offer_id} className="flex items-baseline justify-between gap-3 py-2.5">
              <span lang="en" className="line-clamp-2 min-w-0 font-medium text-stone-900">
                {item.name_en}
              </span>
              <StockNote stock={item.stock} low={item.low_stock} />
            </li>
          ))}
        </ul>
      )}
      {dashboard.restock_alerts > 0 && (
        <p className="rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-900">
          <Link to="/seller/restock" className="font-semibold underline">
            {t("seller.overview.restockAlerts", { count: dashboard.restock_alerts })}
          </Link>
        </p>
      )}
      {listings.low_stock > 0 && (
        <Link to="/seller/products?view=low_stock" className="btn-secondary w-full">
          {t("seller.overview.updateStock")}
        </Link>
      )}
    </section>
  );
}
