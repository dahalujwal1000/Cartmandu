import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { SellerDashboard } from "../../api/client";
import { PageHeader } from "../../components/Panel";
import { QueueList } from "../../components/QueueList";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { formatNpr, formatNumber } from "../../lib/money";
import { useCurrentUser } from "../auth/api";
import { useState } from "react";
import { quantitySchema } from "./schemas";
import { Icon } from "../../components/icons";
import { usePayouts, useSellerDashboard, useUpdateListing } from "./api";
import { sellerErrorKey } from "./errors";
import { SalesChart } from "./SalesChart";
import { StockNote } from "./StockNote";

const SECTION = "surface space-y-3 p-4 sm:p-5";

export function SellerDashboardPage() {
  const { t, i18n } = useTranslation();
  const { data: user } = useCurrentUser();
  const dashboard = useSellerDashboard();
  const narrow = useMediaQuery("(width < 64rem)", false);
  const balance = usePayouts().data?.pages[0]?.balance_paisa;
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
          <dl className="grid grid-cols-3 divide-x divide-stone-200 border-b border-stone-200 bg-white">
            {[
              [t("shopUI.sellerSales"), formatNpr(dashboard.data.sales_gross_paisa, i18n.language)],
              [t("shopUI.sellerOrders"), formatNumber(dashboard.data.sales_orders, i18n.language)],
              [t("shopUI.balance"), balance == null ? "—" : formatNpr(balance, i18n.language)],
            ].map(([label, value]) => (
              <div key={label} className="flex flex-col justify-between gap-2 p-3 sm:p-5">
                <dt className="text-xs text-stone-600 sm:text-sm">{label}</dt>
                <dd className="text-sm font-semibold tabular-nums text-brand-900 wrap-anywhere sm:text-2xl">
                  {value}
                </dd>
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
                className="line-clamp-1 font-medium text-stone-900 after:absolute after:inset-0 hover:text-brand-700 hover:underline"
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

function LowStock({ dashboard, first }: { dashboard: SellerDashboard; first: boolean }) {
  const [editing, setEditing] = useState<string>();
  const [notice, setNotice] = useState("");
  const { t } = useTranslation();
  const { low_stock: items, listings } = dashboard;

  return (
    <section aria-labelledby="low-stock" className={SECTION + (first ? " max-lg:order-first" : "")}>
      <h2 id="low-stock" className="panel-title">
        {t("seller.overview.lowStock")}
      </h2>
      {notice && (
        <p role="status" className="text-sm text-juniper-800">
          {notice}
        </p>
      )}
      {items.length === 0 ? (
        <p className="text-stone-600">{t("seller.overview.noLowStock")}</p>
      ) : (
        <ul className="divide-y divide-stone-100">
          {items.map((item) => (
            <li key={item.offer_id}>
              <button
                type="button"
                aria-expanded={editing === item.offer_id}
                title={t("seller.quick.edit", { name: item.name_en })}
                onClick={() => {
                  setNotice("");
                  setEditing(editing === item.offer_id ? undefined : item.offer_id);
                }}
                className="flex min-h-12 w-full items-center gap-2 py-3 text-left hover:text-brand-700"
              >
                <span lang="en" className="line-clamp-2 min-w-0 flex-1 font-medium text-stone-900">
                  {item.name_en}
                </span>
                <StockNote stock={item.stock} low={item.low_stock} />
                <Icon name="edit" className="size-4 text-brand-700" />
              </button>
              {editing === item.offer_id && (
                <QuantityEditor
                  item={item}
                  close={() => setEditing(undefined)}
                  saved={() => {
                    setEditing(undefined);
                    setNotice(t("seller.quick.saved", { name: item.name_en }));
                  }}
                />
              )}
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

function QuantityEditor({
  item,
  close,
  saved,
}: {
  item: SellerDashboard["low_stock"][number];
  close: () => void;
  saved: () => void;
}) {
  const { t } = useTranslation();
  const update = useUpdateListing();
  const [value, setValue] = useState(String(item.stock));
  const [invalid, setInvalid] = useState(false);
  return (
    <form
      className="space-y-2 pb-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (update.isPending) return;
        const result = quantitySchema.safeParse(value);
        if (!result.success) {
          setInvalid(true);
          return;
        }
        if (result.data === item.stock) {
          close();
          return;
        }
        update.mutate(
          { offerId: item.offer_id, changes: { stock: result.data } },
          { onSuccess: saved },
        );
      }}
    >
      <label className="block text-sm font-medium">
        {t("seller.products.fields.stock")}
        <input
          className="field"
          inputMode="numeric"
          value={value}
          disabled={update.isPending}
          aria-invalid={invalid}
          onChange={(event) => {
            setInvalid(false);
            setValue(event.target.value);
          }}
        />
      </label>
      {invalid && (
        <p role="alert" className="text-sm text-red-700">
          {t("seller.products.validation.stock")}
        </p>
      )}
      {update.isError && (
        <p role="alert" className="text-sm text-red-700">
          {t(sellerErrorKey(update.error))}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="btn-primary" disabled={update.isPending}>
          {t("seller.quick.save")}
        </button>
        <button type="button" className="btn-secondary" disabled={update.isPending} onClick={close}>
          {t("common.cancel")}
        </button>
      </div>
    </form>
  );
}
