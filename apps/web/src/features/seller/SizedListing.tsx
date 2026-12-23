import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { SellerListing } from "../../api/client";
import { OptionText } from "../../components/OptionText";
import { StatusChip } from "../../components/Panel";
import { formatNpr } from "../../lib/money";
import { AddSizes } from "./AddSizes";
import { DetailsEditor } from "./DetailsEditor";
import { ListingEditor } from "./ListingEditor";
import {
  COLUMNS,
  DeliveryTerms,
  ListingName,
  ListingPhoto,
  ROW_ACTION,
  Saved,
  WhichListing,
} from "./ListingRow";
import { PhotosEditor } from "./PhotosEditor";
import { SizesEditor } from "./SizesEditor";
import { StockNote } from "./StockNote";

type Editor = "sizes" | "more" | "details" | "photos";

/** A product that comes in sizes: its name once, then a line per size with its own stock.
 * In a filtered list some of its sizes may be missing, so the button says how many it edits. */
export function SizedListing({ items, filtered }: { items: SellerListing[]; filtered: boolean }) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState<Editor | null>(null);
  const [saved, setSaved] = useState(false);
  const product = items[0]!;
  const name = product.name_en;
  const close = (didSave: boolean) => {
    setEditing(null);
    setSaved(didSave);
  };
  const edit = (what: Editor) => {
    setSaved(false);
    setEditing(what);
  };

  return (
    <li className="px-4 py-3">
      <div
        className={`grid grid-cols-[3rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2 ${COLUMNS}`}
      >
        <ListingPhoto item={product} />
        <div className="row-start-1 min-w-0">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <ListingName item={product} />
            {saved && <Saved />}
          </div>
          <p className="mt-0.5 text-sm text-stone-600">
            <DeliveryTerms item={product} />
          </p>
        </div>
        {editing === null && (
          <div className="col-span-full -ml-3 flex flex-wrap items-center @min-[49rem]:col-span-3 @min-[49rem]:col-start-3 @min-[49rem]:row-start-1 @min-[49rem]:ml-0 @min-[49rem]:justify-end">
            <button type="button" onClick={() => edit("sizes")} className={ROW_ACTION}>
              {filtered
                ? t("seller.products.editThese", { count: items.length })
                : t("seller.products.editSizes")}
              <span className="sr-only"> {t("seller.products.ofProduct", { name })}</span>
            </button>
            {product.can_add_sizes && (
              <button type="button" onClick={() => edit("more")} className={ROW_ACTION}>
                {t("seller.sizes.add")}
                <span className="sr-only"> {t("seller.sizes.toProduct", { name })}</span>
              </button>
            )}
            {product.can_edit_photos && (
              <>
                <button type="button" onClick={() => edit("details")} className={ROW_ACTION}>
                  {t("seller.details.edit")}
                  <span lang="en" className="sr-only">
                    {" "}
                    {name}
                  </span>
                </button>
                <button type="button" onClick={() => edit("photos")} className={ROW_ACTION}>
                  {t("seller.products.photos")}
                  <span lang="en" className="sr-only">
                    {" "}
                    {name}
                  </span>
                </button>
              </>
            )}
            <Link to={`/products/${product.product_slug}`} className={ROW_ACTION}>
              {t("seller.products.viewInShop")}
            </Link>
          </div>
        )}
      </div>
      {editing === "details" && <DetailsEditor item={product} onClose={close} />}
      {editing === "photos" && <PhotosEditor item={product} onClose={close} />}
      {editing === "more" && <AddSizes items={items} onClose={close} />}
      {editing === "sizes" ? (
        <SizesEditor items={items} onClose={close} />
      ) : (
        <ul
          aria-label={t("seller.products.sizesOf", { name })}
          className="mt-2 divide-y divide-stone-100 border-t border-stone-100"
        >
          {items.map((item) => (
            <SizeLine key={item.offer_id} item={item} />
          ))}
        </ul>
      )}
    </li>
  );
}

function SizeLine({ item }: { item: SellerListing }) {
  const { t, i18n } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);

  return (
    <li
      className={`grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 py-1.5 ${COLUMNS}`}
    >
      <p className="flex min-w-0 flex-wrap items-center gap-x-2 @min-[49rem]:col-start-2">
        <OptionText attributes={item.variant_attributes} className="font-semibold text-stone-900" />
        <span className="money text-sm text-stone-600 max-sm:hidden">
          {t("seller.products.sku", { sku: item.sku })}
        </span>
        {!item.is_active && <StatusChip>{t("seller.products.hidden")}</StatusChip>}
        {saved && <Saved />}
      </p>
      <div className="row-start-2 text-sm @min-[49rem]:col-start-3 @min-[49rem]:row-start-1">
        <StockNote stock={item.stock} low={item.low_stock} />
      </div>
      <p className="money col-start-2 row-span-2 row-start-1 text-right font-bold text-stone-900 @min-[49rem]:col-start-4 @min-[49rem]:row-span-1">
        {formatNpr(item.price_paisa, i18n.language)}
      </p>
      {!editing && (
        <div className="col-start-3 row-span-2 row-start-1 -mr-3 @min-[49rem]:col-start-5 @min-[49rem]:row-span-1 @min-[49rem]:mr-0 @min-[49rem]:text-right">
          <button
            type="button"
            onClick={() => {
              setSaved(false);
              setEditing(true);
            }}
            className={ROW_ACTION}
          >
            {t("seller.products.edit")}
            <WhichListing item={item} />
          </button>
        </div>
      )}
      {editing && (
        <div className="col-span-full">
          <ListingEditor
            item={item}
            onClose={(didSave) => {
              setEditing(false);
              setSaved(didSave);
            }}
          />
        </div>
      )}
    </li>
  );
}
