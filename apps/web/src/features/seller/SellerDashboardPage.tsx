import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { SellerDashboard } from "../../api/client";
import { Icon } from "../../components/icons";
import { PageHeader } from "../../components/Panel";
import { QueueList } from "../../components/QueueList";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { formatNpr, formatNumber } from "../../lib/money";
import { useCurrentUser } from "../auth/api";
import { usePayouts, useSellerDashboard } from "./api";
import { sellerErrorKey } from "./errors";
import { LowStock } from "./LowStock";
import { MyRecord } from "./MyRecord";
import { SalesChart } from "./SalesChart";

const SECTION = "surface space-y-3 p-4 sm:p-5";

export function SellerDashboardPage() {
  const { t, i18n } = useTranslation();
  const { data: user } = useCurrentUser();
  const dashboard = useSellerDashboard();
  const narrow = useMediaQuery("(width < 64rem)", false);
  const payouts = usePayouts().data?.pages[0];
  const listings = dashboard.data?.listings;
  const orders = dashboard.data?.orders;
  const stockFirst = !!(
    orders &&
    listings?.low_stock &&
    !orders.to_ship &&
    !orders.failed_delivery &&
    !orders.returns_and_disputes
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title={user?.seller_profile?.business_name ?? t("seller.overview.title")}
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
      {/* Phones: what needs doing comes before the figures. */}
      {narrow && dashboard.data && !dashboard.isError && (
        <NeedsYou orders={dashboard.data.orders} />
      )}
      {listings && dashboard.data && !dashboard.isError && (
        <div className="surface overflow-hidden">
          <dl className="grid grid-cols-2 divide-x divide-stone-200 border-b border-stone-200 bg-white lg:grid-cols-3">
            {[
              {
                label: t("shopUI.sellerSales"),
                value: formatNpr(dashboard.data.sales_gross_paisa, i18n.language),
              },
              {
                label: t("shopUI.sellerOrders"),
                value: formatNumber(dashboard.data.sales_orders, i18n.language),
              },
              {
                label: t("seller.payouts.ready"),
                value: payouts ? formatNpr(payouts.ready_paisa, i18n.language) : "—",
                note:
                  !!payouts?.on_hold_paisa &&
                  t("seller.payouts.onHoldAmount", {
                    amount: formatNpr(payouts.on_hold_paisa, i18n.language),
                  }),
              },
            ].map(({ label, value, note }) => (
              // Figures side by side share their rows, so amounts line up under labels of any length.
              // Below desktop width the third has a row of its own: "Rs. 10,08,929.45" needs the room.
              <div
                key={label}
                className="row-span-3 grid grid-rows-subgrid gap-1 p-3 max-lg:nth-2:border-e-0 max-lg:last:col-span-2 max-lg:last:border-t max-lg:last:border-stone-200 sm:p-5"
              >
                <dt className="text-xs text-stone-600 sm:text-sm">{label}</dt>
                <dd className="text-lg font-semibold tabular-nums text-brand-900 wrap-anywhere sm:text-2xl">
                  {value}
                </dd>
                {note && <dd className="text-xs text-pretty text-stone-600 sm:text-sm">{note}</dd>}
              </div>
            ))}
          </dl>
          <div className="grid grid-cols-3 divide-x divide-stone-200 bg-stone-50">
            {(["all", "low_stock", "hidden"] as const).map((view) => (
              <Link
                key={view}
                to={view === "all" ? "/seller/products" : `/seller/products?view=${view}`}
                className="group flex min-w-0 flex-col justify-between gap-1 sm:flex-row sm:items-center px-3 py-3 text-sm text-stone-700 hover:bg-stone-50 focus-visible:-outline-offset-2 sm:px-5"
              >
                <span className="flex items-center justify-between gap-1 group-hover:underline">
                  {view === "all" ? t("seller.products.title") : t(`seller.products.views.${view}`)}
                  <Icon name="chevron" className="hidden size-4 text-stone-500 sm:block" />
                </span>
                <span className="money text-base font-semibold text-brand-900">
                  {formatNumber(listings[view], i18n.language)}
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}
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
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <div className="max-lg:contents lg:space-y-5">
            {!narrow && <NeedsYou orders={dashboard.data.orders} />}
            <div className="max-lg:order-3">
              <Sales dashboard={dashboard.data} />
            </div>
          </div>
          <div className={`max-lg:contents lg:space-y-5 ${stockFirst ? "lg:order-first" : ""}`}>
            <LowStock dashboard={dashboard.data} first={stockFirst} />
            {dashboard.data.top_products.length > 0 && (
              <div className="max-lg:order-4">
                <BestSellers items={dashboard.data.top_products} />
              </div>
            )}
            <div className="max-lg:order-5">
              <MyRecord dashboard={dashboard.data} slug={user?.seller_profile?.slug} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function NeedsYou({ orders }: { orders: SellerDashboard["orders"] }) {
  const { t } = useTranslation();
  const actions = [
    {
      label: "seller.overview.toShip",
      count: orders.to_ship,
      to: "/seller/orders?view=to_ship",
      always: true,
    },
    {
      label: "seller.overview.failed",
      count: orders.failed_delivery,
      to: "/seller/orders?view=failed_delivery",
    },
    {
      label: "seller.overview.returns",
      count: orders.returns_and_disputes,
      to: "/seller/returns",
    },
  ].filter((cell) => cell.count > 0 || cell.always);
  const waiting = [
    {
      label: "seller.overview.onTheWay",
      count: orders.on_the_way,
      to: "/seller/orders?view=on_the_way",
    },
    {
      label: "seller.overview.awaitingPayment",
      count: orders.awaiting_payment,
      to: "/seller/orders?view=awaiting_payment",
    },
  ];
  const clear = actions.every((cell) => cell.count === 0);
  const rows = [...actions, ...waiting.map((row) => ({ ...row, urgent: false }))].filter(
    (row) => row.count > 0,
  );

  return (
    <section aria-labelledby="needs-you" className="surface overflow-hidden">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 pt-4 last:pb-4 sm:px-5">
        <h2 id="needs-you" className="panel-title">
          {t("seller.overview.needsYou")}
        </h2>
        {clear && <p className="text-sm text-stone-600">{t("seller.overview.allClear")}</p>}
      </div>
      {orders.last_day > 0 && (
        <p className="mx-4 mt-3 rounded-lg bg-amber-50 px-3 py-2.5 text-[0.95rem] font-semibold text-amber-900 sm:mx-5">
          {t("seller.overview.lastDay", { count: orders.last_day })}
        </p>
      )}
      {rows.length > 0 && <QueueList rows={rows} />}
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
        <div>
          <p className="text-stone-700">{t("seller.overview.noSales")}</p>
          <Link
            to="/seller/analytics"
            className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-700 underline"
          >
            {t("shopUI.checkViews")}
          </Link>
        </div>
      )}
      {dashboard.sales_orders > 0 && (
        <p className="text-xs leading-relaxed text-pretty text-stone-500">
          {t("seller.overview.salesNote")}
        </p>
      )}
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
      <ol className="divide-y divide-stone-100">
        {items.map((item, index) => (
          <li key={item.product_slug} className="relative flex items-center gap-3 py-2.5">
            <span className="money w-5 shrink-0 text-sm font-semibold text-stone-500">
              {formatNumber(index + 1, lang)}
            </span>
            <span className="min-w-0 flex-1">
              <Link
                to={`/products/${item.product_slug}`}
                lang="en"
                className="line-clamp-2 font-medium text-stone-900 after:absolute after:inset-0 hover:text-brand-700 hover:underline"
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
    </section>
  );
}
