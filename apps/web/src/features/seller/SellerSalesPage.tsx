import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { SellerSaleOut } from "../../api/client";
import { EmptyState } from "../../components/Panel";
import { formatNpr, formatNumber } from "../../lib/money";
import { nameWithOption, optionValues } from "../../lib/options";
import { saleName, useSellerSales } from "../sales/api";
import { Countdown } from "../sales/Countdown";
import { sellerErrorKey } from "./errors";
import { JoinSale } from "./JoinSale";

type SaleOffer = SellerSaleOut["offers"][number];

/** Festival sales a seller can join (N9, decision D3): each product at the seller's own sale
 * price, at least 5% below today's price, for a number of units the seller chooses. */
export function SellerSalesPage() {
  const { t } = useTranslation();
  const sales = useSellerSales();

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="page-title">{t("seller.sales.title")}</h1>
        <p className="page-lead">{t("seller.sales.intro")}</p>
      </div>
      {sales.isPending ? (
        <div aria-busy="true" className="h-40 animate-pulse rounded-xl bg-stone-200">
          <p className="sr-only">{t("common.loading")}</p>
        </div>
      ) : sales.isError ? (
        <p role="alert" className="text-red-700">
          {t(sellerErrorKey(sales.error))}
        </p>
      ) : sales.data.length === 0 ? (
        <EmptyState title={t("seller.sales.none")} />
      ) : (
        sales.data.map((sale) => <SaleSection key={sale.event.id} sale={sale} />)
      )}
    </div>
  );
}

function SaleSection({ sale }: { sale: SellerSaleOut }) {
  const { t, i18n } = useTranslation();
  const { event, offers } = sale;
  const headingId = `sale-${event.id}`;
  const running = event.status === "running";

  return (
    <section aria-labelledby={headingId} className="surface space-y-4 p-5">
      <div className="space-y-1">
        <h2 id={headingId} className="panel-title">
          {saleName(event, i18n.language)}
        </h2>
        <p className="flex flex-wrap items-baseline gap-x-2 text-stone-700">
          <span>{t(running ? "sale.endsIn" : "sale.startsIn")}</span>
          <Countdown to={running ? event.ends_at : event.starts_at} className="font-semibold" />
        </p>
      </div>
      {offers.length > 0 && (
        <ul className="divide-y divide-stone-100 text-sm">
          {byProductAndPrice(offers).map((line) => (
            <Joined key={line[0]!.offer_id} offers={line} />
          ))}
        </ul>
      )}
      <JoinSale sale={sale} />
    </section>
  );
}

function byProductAndPrice(offers: SaleOffer[]): SaleOffer[][] {
  const lines = new Map<string, SaleOffer[]>();
  for (const offer of offers) {
    const key = `${offer.product_slug} ${offer.sale_price_paisa}`;
    lines.set(key, [...(lines.get(key) ?? []), offer]);
  }
  return [...lines.values()];
}

/** The sizes of a product at one sale price are one line, with what each of them sold. */
function Joined({ offers }: { offers: SaleOffer[] }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { product_slug, product_name, variant_attributes, sale_price_paisa } = offers[0]!;
  const several = offers.length > 1;
  const sum = (key: "units_sold" | "unit_cap") =>
    formatNumber(
      offers.reduce((total, offer) => total + offer[key], 0),
      lang,
    );
  const perSize = offers.map((offer) =>
    t("seller.sales.perSize", {
      size: optionValues(offer.variant_attributes, t),
      sold: formatNumber(offer.units_sold, lang),
      cap: formatNumber(offer.unit_cap, lang),
    }),
  );

  return (
    <li className="py-2">
      <Link
        to={`/products/${product_slug}`}
        className="font-medium text-stone-900 underline-offset-2 hover:underline"
      >
        {several ? product_name : nameWithOption(product_name, variant_attributes, t)}
      </Link>{" "}
      {t(several ? "seller.sales.joinedSizes" : "seller.sales.joined", {
        count: offers.length,
        price: formatNpr(sale_price_paisa, lang),
        sold: sum("units_sold"),
        cap: sum("unit_cap"),
      })}
      {several && <span className="text-stone-600"> ({perSize.join(", ")})</span>}
    </li>
  );
}
