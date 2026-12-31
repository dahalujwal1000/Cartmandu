import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

import type { SellerListing, SellerSaleOut } from "../../api/client";
import { FormField } from "../../components/FormField";
import { formatNpr, formatNumber, parseNpr } from "../../lib/money";
import { nameWithOption, optionValues } from "../../lib/options";
import { saleName, useOptIn } from "../sales/api";
import { sellerErrorKey } from "./errors";
import { ProductFinder, ProductLine } from "./ProductFinder";

const MIN_DROP_PERCENT = 5;
const MAX_UNITS = 10_000;

/** Put products in one sale, one after the other: find it, then its sale price and units. */
export function JoinSale({ sale }: { sale: SellerSaleOut }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [product, setProduct] = useState<SellerListing[] | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const joined = new Set(sale.offers.map((o) => o.offer_id));

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="btn-primary max-sm:w-full">
        {t("seller.sales.add")}
      </button>
    );
  }
  return (
    <div className="space-y-3 border-t border-stone-100 pt-4">
      {done && (
        <p role="status" className="rounded-lg bg-juniper-50 px-3 py-2.5 text-sm text-juniper-800">
          {done}
        </p>
      )}
      {product ? (
        <SaleTerms
          sale={sale}
          product={product}
          onBack={() => setProduct(null)}
          onDone={(message) => {
            setDone(message);
            setProduct(null);
          }}
        />
      ) : (
        <>
          <p className="text-sm font-medium text-stone-900">{t("seller.sales.which")}</p>
          <ProductFinder
            usable={(l) => l.is_active && !joined.has(l.offer_id)}
            none={t("seller.sales.noProducts")}
            noMatch={(q) => t("seller.sales.noMatch", { q })}
            row={(found) => (
              <button
                type="button"
                onClick={() => {
                  setDone(null);
                  setProduct(found);
                }}
                className="flex min-h-14 w-full items-center gap-3 px-3 py-2 transition-colors duration-150 hover:bg-stone-50 active:bg-stone-100"
              >
                <ProductLine product={found} />
              </button>
            )}
          />
        </>
      )}
    </div>
  );
}

/** One sale price and number of units for all sizes of the product, or for one of them. */
function SaleTerms({
  sale,
  product,
  onBack,
  onDone,
}: {
  sale: SellerSaleOut;
  product: SellerListing[];
  onBack: () => void;
  onDone: (message: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const optIn = useOptIn(sale.event.id);
  const [offerId, setOfferId] = useState(""); // empty: every size
  const [price, setPrice] = useState("");
  const [units, setUnits] = useState("");
  const [asked, setAsked] = useState(false);

  const sized = Object.keys(product[0]!.variant_attributes).length > 0;
  const allSizes = sized && offerId === "";
  const chosen = product.filter((l) => offerId === "" || l.offer_id === offerId);
  const regular = Math.min(...chosen.map((l) => l.price_paisa));
  const max = Math.floor((regular * (100 - MIN_DROP_PERCENT)) / 100);
  const limit = t("seller.sales.limit", {
    max: formatNpr(max, lang),
    price: formatNpr(regular, lang),
  });
  const paisa = parseNpr(price);
  const priceFits = paisa !== null && paisa > 0 && paisa <= max;
  const cap = Number(units);
  const unitsFit = Number.isInteger(cap) && cap >= 1 && cap <= MAX_UNITS;

  function submit(event: FormEvent) {
    event.preventDefault();
    setAsked(true);
    if (!priceFits || !unitsFit) return;
    const { offer_id, name_en, variant_attributes } = chosen[0]!;
    optIn.mutate(
      { offer_id, sale_price_paisa: paisa, unit_cap: cap, all_sizes: allSizes },
      {
        onSuccess: (offers) =>
          onDone(
            t(allSizes ? "seller.sales.doneSizes" : "seller.sales.done", {
              count: offers.length,
              name: allSizes ? name_en : nameWithOption(name_en, variant_attributes, t),
              sale: saleName(sale.event, lang),
              price: formatNpr(paisa, lang),
            }),
          ),
      },
    );
  }

  return (
    <form noValidate onSubmit={submit} className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-stone-200 px-3 py-2">
        <span className="flex min-w-0 flex-1 basis-60 items-center gap-3">
          <ProductLine product={product} />
        </span>
        <button type="button" onClick={onBack} className="btn-ghost max-sm:w-full">
          {t("seller.sales.change")}
        </button>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {sized && (
          <SizeChoice
            sizes={product}
            others={sale.offers.some((o) => o.product_slug === product[0]!.product_slug)}
            value={offerId}
            onChange={setOfferId}
          />
        )}
        <FormField
          label={t("seller.sales.price")}
          inputMode="decimal"
          value={price}
          hint={limit}
          error={asked && !priceFits ? limit : undefined}
          onChange={(event) => setPrice(event.target.value)}
        />
        <FormField
          label={t(allSizes ? "seller.sales.unitsPerSize" : "seller.sales.units")}
          inputMode="numeric"
          value={units}
          error={
            asked && !unitsFit
              ? t("seller.sales.badUnits", { max: formatNumber(MAX_UNITS, lang) })
              : undefined
          }
          onChange={(event) => setUnits(event.target.value)}
        />
      </div>
      {optIn.isError && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-800">
          {t(sellerErrorKey(optIn.error))}
        </p>
      )}
      <button type="submit" disabled={optIn.isPending} className="btn-primary max-sm:w-full">
        {t("seller.sales.join")}
      </button>
    </form>
  );
}

function SizeChoice({
  sizes,
  others,
  value,
  onChange,
}: {
  sizes: SellerListing[];
  /** Some of the product's sizes are in the sale already, so these are the others. */
  others: boolean;
  value: string;
  onChange: (offerId: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <label className="block space-y-1 text-sm font-medium">
      <span className="block">{t("seller.sales.sizes")}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="field w-full"
      >
        <option value="">{t(others ? "seller.sales.otherSizes" : "seller.sales.allSizes")}</option>
        {sizes.map((l) => (
          <option key={l.offer_id} value={l.offer_id}>
            {optionValues(l.variant_attributes, t)}
          </option>
        ))}
      </select>
    </label>
  );
}
