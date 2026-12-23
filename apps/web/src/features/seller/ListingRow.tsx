import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { SellerListing } from "../../api/client";
import { OptionText } from "../../components/OptionText";
import { StatusChip } from "../../components/Panel";
import { formatNpr } from "../../lib/money";
import { ProductImage, mismatched } from "../catalog/ProductImage";
import { AddSizes } from "./AddSizes";
import { DetailsEditor } from "./DetailsEditor";
import { ListingEditor } from "./ListingEditor";
import { PhotosEditor } from "./PhotosEditor";
import { StockNote } from "./StockNote";

// A row action: text until hovered, still a 44px target.
export const ROW_ACTION =
  "inline-flex min-h-11 items-center rounded-lg px-3 text-[0.9375rem] font-semibold text-brand-700 transition-colors duration-150 hover:bg-brand-50 hover:text-brand-800";

/** The table's columns: photo, name, stock, price, actions. Every row and size shares them. */
export const COLUMNS = "@min-[49rem]:grid-cols-[3rem_minmax(0,1fr)_7rem_7rem_12rem]";

type Editor = "offer" | "details" | "photos" | "sizes";

/** One listing: up to 49rem picture and name on top, actions and price under them, then one line. */
export function ListingRow({ item }: { item: SellerListing }) {
  const { t, i18n } = useTranslation();
  const [editing, setEditing] = useState<Editor | null>(null);
  const [saved, setSaved] = useState(false);
  const sized = Object.keys(item.variant_attributes).length > 0;
  const close = (didSave: boolean) => {
    setEditing(null);
    setSaved(didSave);
  };
  const edit = (what: Editor) => {
    setSaved(false);
    setEditing(what);
  };

  return (
    <li
      className={`grid grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-3 ${COLUMNS}`}
    >
      <ListingPhoto item={item} />
      <div className="col-span-2 row-start-1 min-w-0 @min-[49rem]:col-span-1">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <ListingName item={item} />
          {!item.is_active && <StatusChip>{t("seller.products.hidden")}</StatusChip>}
          {saved && <Saved />}
        </div>
        <p className="mt-0.5 flex flex-wrap gap-x-2 text-sm text-stone-600">
          <OptionText
            attributes={item.variant_attributes}
            className="font-semibold text-stone-900"
          />
          <span className="money">{t("seller.products.sku", { sku: item.sku })}</span>
          <DeliveryTerms item={item} />
        </p>
      </div>
      <div className="col-span-2 row-start-2 text-sm @min-[49rem]:col-span-1 @min-[49rem]:col-start-3 @min-[49rem]:row-start-1">
        <StockNote stock={item.stock} low={item.low_stock} />
      </div>
      <p className="money col-start-3 row-start-2 text-right font-bold text-stone-900 @min-[49rem]:col-start-4 @min-[49rem]:row-start-1">
        {formatNpr(item.price_paisa, i18n.language)}
      </p>
      {editing === null ? (
        <div className="col-span-full row-start-3 -ml-3 flex flex-wrap items-center @min-[49rem]:col-span-1 @min-[49rem]:col-start-5 @min-[49rem]:row-start-1 @min-[49rem]:ml-0 @min-[49rem]:justify-end">
          <button type="button" onClick={() => edit("offer")} className={ROW_ACTION}>
            {t("seller.products.edit")}
            <WhichListing item={item} />
          </button>
          {item.can_edit_photos && (
            <>
              <button type="button" onClick={() => edit("details")} className={ROW_ACTION}>
                {t("seller.details.edit")}
                <WhichListing item={item} />
              </button>
              <button type="button" onClick={() => edit("photos")} className={ROW_ACTION}>
                {t("seller.products.photos")}
                <WhichListing item={item} />
              </button>
            </>
          )}
          <Link to={`/products/${item.product_slug}`} className={ROW_ACTION}>
            {t("seller.products.viewInShop")}
          </Link>
        </div>
      ) : (
        <div className="col-span-full row-start-3 @min-[49rem]:row-start-2">
          {editing === "offer" && (
            <ListingEditor
              item={item}
              onClose={close}
              onDivide={item.can_add_sizes && !sized ? () => edit("sizes") : undefined}
            />
          )}
          {editing === "sizes" && <AddSizes items={[item]} onClose={close} />}
          {editing === "details" && <DetailsEditor item={item} onClose={close} />}
          {editing === "photos" && <PhotosEditor item={item} onClose={close} />}
        </div>
      )}
    </li>
  );
}

export function ListingPhoto({ item }: { item: SellerListing }) {
  return (
    <div className="row-start-1 h-12 w-12 overflow-hidden rounded-lg bg-stone-100 ring-1 ring-stone-200/70 ring-inset">
      <ProductImage image={item.image} size="thumb" className="h-full w-full" />
    </div>
  );
}

export function ListingName({ item }: { item: SellerListing }) {
  const { t } = useTranslation();
  return (
    <>
      <h2
        lang="en"
        className="line-clamp-2 min-w-0 font-sans text-[0.975rem] leading-snug font-semibold tracking-normal text-stone-900"
      >
        {item.name_en}
      </h2>
      {(!item.image || mismatched(item.image)) && (
        <span className="text-xs font-semibold text-amber-800">{t("catalog.noImage")}</span>
      )}
    </>
  );
}

/** What delivery costs and how long it takes. A listing with a size has it on a line of its own. */
export function DeliveryTerms({ item }: { item: SellerListing }) {
  const { t, i18n } = useTranslation();
  const days = { min: item.delivery_days_min, max: item.delivery_days_max };
  const sized = Object.keys(item.variant_attributes).length > 0;
  return (
    <span className={`max-sm:hidden ${sized ? "basis-full" : "before:mr-2 before:content-['·']"}`}>
      {item.delivery_fee_paisa === 0
        ? t("seller.products.freeDelivery", days)
        : t("seller.products.delivery", {
            ...days,
            fee: formatNpr(item.delivery_fee_paisa, i18n.language),
          })}
      {!item.cod_available && <> · {t("seller.products.noCod")}</>}
    </span>
  );
}

export function Saved() {
  const { t } = useTranslation();
  return (
    <span role="status" className="text-sm font-semibold whitespace-nowrap text-juniper-700">
      {t("seller.products.saved")}
    </span>
  );
}

/** For screen readers: which product, and which size of it, a row action belongs to. */
export function WhichListing({ item }: { item: SellerListing }) {
  return (
    <span className="sr-only">
      {" "}
      <span lang="en">{item.name_en}</span> <OptionText attributes={item.variant_attributes} />
    </span>
  );
}
