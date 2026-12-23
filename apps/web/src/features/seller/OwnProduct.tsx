import { useTranslation } from "react-i18next";

import type { SellerListing } from "../../api/client";
import { DetailsEditor } from "./DetailsEditor";
import { ROW_ACTION } from "./ListingRow";
import { PhotosEditor } from "./PhotosEditor";

type ToAdd = NonNullable<SellerListing["to_add"]>[number];

/** What a seller can change in a product they added, and what it still lacks. */
export type ProductEdit = "details" | "photos" | ToAdd;

type Props = { item: SellerListing; onEdit: (what: ProductEdit) => void };

export function OwnProductActions({ item, onEdit }: Props) {
  const { t } = useTranslation();
  if (!item.can_edit_photos) return null;
  return (
    <>
      <button type="button" onClick={() => onEdit("details")} className={ROW_ACTION}>
        {t("seller.details.edit")}
        <ProductName item={item} />
      </button>
      <button type="button" onClick={() => onEdit("photos")} className={ROW_ACTION}>
        {t("seller.products.photos")}
        <ProductName item={item} />
      </button>
    </>
  );
}

/** What would help buyers find and trust the product, each leading to where it is added. */
export function ToImprove({ item, onEdit }: Props) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap gap-2">
      {item.to_add?.map((what) => (
        <button
          key={what}
          type="button"
          onClick={() => onEdit(what)}
          className="press inline-flex min-h-11 items-center rounded-full border border-dashed border-stone-400 bg-white px-3.5 text-left text-sm font-medium text-stone-800 hover:border-brand-700 hover:text-brand-800 active:bg-stone-200"
        >
          {t(`seller.check.${what}`)}
          <ProductName item={item} />
        </button>
      ))}
    </div>
  );
}

export function OwnProductEditor({
  what,
  item,
  onClose,
}: {
  what: ProductEdit;
  item: SellerListing;
  onClose: (saved: boolean) => void;
}) {
  if (what === "photos") return <PhotosEditor item={item} onClose={onClose} />;
  return (
    <DetailsEditor item={item} start={what === "details" ? undefined : what} onClose={onClose} />
  );
}

/** For screen readers: which product an action belongs to. */
function ProductName({ item }: { item: SellerListing }) {
  return (
    <span lang="en" className="sr-only">
      {" "}
      {item.name_en}
    </span>
  );
}
