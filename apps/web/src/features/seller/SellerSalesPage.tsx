import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

import { EmptyState } from "../../components/Panel";
import type { SellerSaleOut } from "../../api/client";
import { formatNpr, formatNumber, parseNpr } from "../../lib/money";
import { nameWithOption } from "../../lib/options";
import { saleName, useOptIn, useSellerSales } from "../sales/api";
import { Countdown } from "../sales/Countdown";
import { useListings } from "./api";
import { sellerErrorKey } from "./errors";

const MIN_DROP_PERCENT = 5;
const MAX_UNITS = 10_000;

/** Festival sales a seller can join (N9, decision D3): each listing at the seller's own sale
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
  const lang = i18n.language;
  const { event, offers } = sale;
  const headingId = `sale-${event.id}`;
  const running = event.status === "running";

  return (
    <section aria-labelledby={headingId} className="surface space-y-4 p-5">
      <div className="space-y-1">
        <h2 id={headingId} className="panel-title">
          {saleName(event, lang)}
        </h2>
        <p className="flex flex-wrap items-baseline gap-x-2 text-stone-700">
          <span>{t(running ? "sale.endsIn" : "sale.startsIn")}</span>
          <Countdown to={running ? event.ends_at : event.starts_at} className="font-semibold" />
        </p>
      </div>
      {offers.length > 0 && (
        <ul className="divide-y divide-stone-100 text-sm">
          {offers.map((o) => (
            <li key={o.offer_id} className="py-2">
              {t("seller.sales.joined", {
                name: nameWithOption(o.product_name, o.variant_attributes, t),
                price: formatNpr(o.sale_price_paisa, lang),
                sold: formatNumber(o.units_sold, lang),
                cap: formatNumber(o.unit_cap, lang),
              })}
            </li>
          ))}
        </ul>
      )}
      <OptInForm sale={sale} />
    </section>
  );
}

function OptInForm({ sale }: { sale: SellerSaleOut }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const listings = useListings("", "all");
  const optIn = useOptIn(sale.event.id);
  const joined = new Set(sale.offers.map((o) => o.offer_id));
  const choices = (listings.data?.pages.flatMap((p) => p.items) ?? []).filter(
    (l) => l.is_active && !joined.has(l.offer_id),
  );
  const [offerId, setOfferId] = useState("");
  const [price, setPrice] = useState("");
  const [units, setUnits] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const id = sale.event.id;

  function submit(e: FormEvent) {
    e.preventDefault();
    setDone(null);
    const listing = choices.find((l) => l.offer_id === offerId);
    if (!listing) return setProblem(t("seller.sales.pickListing"));
    const paisa = parseNpr(price);
    const max = Math.floor((listing.price_paisa * (100 - MIN_DROP_PERCENT)) / 100);
    if (paisa === null || paisa <= 0 || paisa > max) {
      return setProblem(
        t("seller.sales.tooHigh", {
          price: formatNpr(listing.price_paisa, lang),
          max: formatNpr(max, lang),
        }),
      );
    }
    const cap = Number(units);
    if (!Number.isInteger(cap) || cap < 1 || cap > MAX_UNITS) {
      return setProblem(t("seller.sales.badUnits", { max: formatNumber(MAX_UNITS, lang) }));
    }
    setProblem(null);
    optIn.mutate(
      { offer_id: listing.offer_id, sale_price_paisa: paisa, unit_cap: cap },
      {
        onSuccess: () => {
          setDone(
            t("seller.sales.done", {
              name: nameWithOption(listing.name_en, listing.variant_attributes, t),
              sale: saleName(sale.event, lang),
              price: formatNpr(paisa, lang),
            }),
          );
          setOfferId("");
          setPrice("");
          setUnits("");
        },
      },
    );
  }

  return (
    <form
      onSubmit={submit}
      noValidate
      className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr_auto] sm:items-end"
    >
      <label className="space-y-1 text-sm font-medium" htmlFor={`listing-${id}`}>
        <span className="block">{t("seller.sales.listing")}</span>
        <select
          id={`listing-${id}`}
          value={offerId}
          onChange={(e) => setOfferId(e.target.value)}
          className="field w-full"
        >
          <option value="">{t("seller.sales.choose")}</option>
          {choices.map((l) => (
            <option key={l.offer_id} value={l.offer_id}>
              {t("seller.sales.option", {
                name: nameWithOption(l.name_en, l.variant_attributes, t),
                price: formatNpr(l.price_paisa, lang),
              })}
            </option>
          ))}
        </select>
      </label>
      <label className="space-y-1 text-sm font-medium" htmlFor={`price-${id}`}>
        <span className="block">{t("seller.sales.price")}</span>
        <input
          id={`price-${id}`}
          type="number"
          inputMode="decimal"
          min="1"
          step="0.01"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          className="field w-full"
        />
      </label>
      <label className="space-y-1 text-sm font-medium" htmlFor={`units-${id}`}>
        <span className="block">{t("seller.sales.units")}</span>
        <input
          id={`units-${id}`}
          type="number"
          inputMode="numeric"
          min="1"
          max={MAX_UNITS}
          step="1"
          value={units}
          onChange={(e) => setUnits(e.target.value)}
          className="field w-full"
        />
      </label>
      <button type="submit" disabled={optIn.isPending} className="btn-primary">
        {t("seller.sales.join")}
      </button>
      {problem && <p className="text-sm text-red-700 sm:col-span-4">{problem}</p>}
      {optIn.isError && (
        <p role="alert" className="text-sm text-red-700 sm:col-span-4">
          {t(sellerErrorKey(optIn.error))}
        </p>
      )}
      {done && (
        <p role="status" className="text-sm text-juniper-800 sm:col-span-4">
          {done}
        </p>
      )}
    </form>
  );
}
