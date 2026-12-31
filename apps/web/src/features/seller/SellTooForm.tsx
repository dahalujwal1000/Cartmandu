import { useId, useState, type ChangeEvent, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";

import { ApiError, type ProductDetail } from "../../api/client";
import { FormField } from "../../components/FormField";
import { formatNpr } from "../../lib/money";
import { productName } from "../../lib/productName";
import { sizeName } from "../../lib/options";
import { fieldErrors, type FieldErrors } from "../auth/schemas";
import { hasChoice, listingLink, soldBy } from "../catalog/choice";
import { useSellToo } from "./api";
import { sellerErrorKey } from "./errors";
import { NEW_OFFER, offerForm } from "./offerForm";
import { OfferFields } from "./OfferFields";
import { offerSchema, type OfferForm, quantitySchema, sizedOfferSchema } from "./schemas";
import { type SizeRow, StockPerSize } from "./StockPerSize";

type Props = { product: ProductDetail; sellerId: string; verified: boolean };

/** Price, delivery and stock. A product in sizes asks for the stock of each one not sold yet. */
export function SellTooForm({ product, sellerId, verified }: Props) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const navigate = useNavigate();
  const sell = useSellToo(product.slug);
  const { own, others } = soldBy(product.variants, sellerId);
  const sized = hasChoice(product.variants);
  const [form, setForm] = useState<OfferForm>(() => {
    const mine = own[0]?.offers.find((offer) => offer.seller_id === sellerId);
    return mine ? offerForm(mine) : NEW_OFFER; // another size usually costs the same
  });
  const [stocks, setStocks] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<FieldErrors<OfferForm>>({});
  const [wrong, setWrong] = useState<ReadonlySet<string>>(new Set());
  const [noStock, setNoStock] = useState(false);
  const rows = others.map((variant) => ({
    id: variant.id,
    size: String(variant.attributes.size ?? ""),
    stock: stocks[variant.id] ?? "",
  }));

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const parsed = (sized ? sizedOfferSchema : offerSchema).safeParse(form);
    const found: FieldErrors<OfferForm> = parsed.success ? {} : fieldErrors(parsed.error);
    const { sizes, wrong } = readStocks(rows);
    if (parsed.success && product.mrp_paisa && parsed.data.price_paisa > product.mrp_paisa) {
      found.price_paisa = "seller.products.validation.priceAboveMrp";
    }
    setErrors(found);
    setWrong(wrong);
    setNoStock(sized && sizes.length === 0 && wrong.size === 0);
    if (!parsed.success || found.price_paisa || (sized && (!sizes.length || wrong.size))) return;
    sell.mutate(
      { ...parsed.data, ...(sized && { sizes }) },
      {
        onSuccess: () =>
          navigate("/seller/products", { state: { created: productName(product, lang) } }),
      },
    );
  }

  const text = (key: Exclude<keyof OfferForm, "cod_available">) => ({
    value: form[key],
    error: errors[key] && t(errors[key]),
    onChange: (event: ChangeEvent<HTMLInputElement>) =>
      setForm((now) => ({ ...now, [key]: event.target.value })),
  });

  if (others.length === 0) return <AlreadySelling name={product.name_en} />;
  return (
    <form noValidate onSubmit={onSubmit} className="surface space-y-6 p-4 sm:p-6">
      <fieldset className="space-y-4">
        <legend className="panel-title mb-3">{t("seller.newProduct.offerDetails")}</legend>
        <OfferFields
          text={text}
          priceHint={
            product.mrp_paisa
              ? t("seller.products.mrpLimit", { amount: formatNpr(product.mrp_paisa, lang) })
              : undefined
          }
          cod={form.cod_available}
          onCod={(cod_available) => setForm((now) => ({ ...now, cod_available }))}
        />
      </fieldset>
      {sized ? (
        <SizeStocks
          own={own.map((variant) => String(variant.attributes.size ?? ""))}
          rows={rows}
          wrong={wrong}
          noStock={noStock}
          onChange={(id, stock) => setStocks((now) => ({ ...now, [id]: stock }))}
        />
      ) : (
        <div className="max-w-40">
          <FormField
            label={t("seller.products.fields.stock")}
            inputMode="numeric"
            {...text("stock")}
          />
        </div>
      )}
      {sell.isError && <Refused error={sell.error} name={product.name_en} />}
      <button
        type="submit"
        disabled={sell.isPending || !verified}
        className="btn-primary max-sm:w-full"
      >
        {sell.isPending ? t("seller.newProduct.submitting") : t("seller.newProduct.submit")}
      </button>
    </form>
  );
}

/** The sizes with a stock, and those whose stock is not a number. An empty one is not for sale. */
function readStocks(rows: SizeRow[]) {
  const wrong = new Set<string>();
  const sizes = rows.flatMap(({ id, size, stock }) => {
    if (!stock.trim()) return [];
    const parsed = quantitySchema.safeParse(stock);
    if (parsed.success) return [{ size, stock: parsed.data }];
    wrong.add(id);
    return [];
  });
  return { sizes, wrong };
}

function SizeStocks({
  own,
  rows,
  wrong,
  noStock,
  onChange,
}: {
  own: string[];
  rows: SizeRow[];
  wrong: ReadonlySet<string>;
  noStock: boolean;
  onChange: (id: string, stock: string) => void;
}) {
  const { t } = useTranslation();
  const hintId = useId();
  return (
    <div role="group" aria-describedby={hintId} className="space-y-2">
      <StockPerSize rows={rows} wrong={wrong} onChange={onChange} />
      <p id={hintId} className="text-sm text-stone-600">
        {t("seller.sellToo.emptySize")}
      </p>
      {own.length > 0 && (
        <p className="text-sm text-stone-600">
          {t("catalog.youSellSizes", {
            count: own.length,
            sizes: own.map((size) => sizeName(size, t)).join(", "),
          })}
        </p>
      )}
      {noStock && (
        <p role="alert" className="text-sm text-red-700">
          {t("seller.sellToo.noStock")}
        </p>
      )}
    </div>
  );
}

function AlreadySelling({ name }: { name: string }) {
  const { t } = useTranslation();
  return (
    <div className="surface space-y-3 p-4">
      <p>{t("catalog.youSell")}</p>
      <Link to={listingLink(name)} className="btn-primary">
        {t("catalog.myListing")}
      </Link>
    </div>
  );
}

function Refused({ error, name }: { error: unknown; name: string }) {
  const { t } = useTranslation();
  const selling = error instanceof ApiError && error.problem.code === "already_selling";
  return (
    <div className="rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-800">
      <p role="alert">{t(sellerErrorKey(error))}</p>
      {selling && (
        <Link to={listingLink(name)} className="inline-flex min-h-11 items-center underline">
          {t("catalog.myListing")}
        </Link>
      )}
    </div>
  );
}
