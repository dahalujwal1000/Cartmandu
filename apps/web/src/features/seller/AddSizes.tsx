import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

import type { SellerListing } from "../../api/client";
import { useAddSizes } from "./api";
import { EditorEnd } from "./EditorEnd";
import { readSizes, SizesField, type SizeDraft } from "./SizesField";

/** More sizes for a product the seller added, or the first ones: then they take the place of its
 * one stock. The price and the delivery stay as they are. */
export function AddSizes({
  items,
  onClose,
}: {
  items: SellerListing[];
  onClose: (saved: boolean) => void;
}) {
  const { t } = useTranslation();
  const product = items[0]!;
  const add = useAddSizes(product.offer_id);
  const [sizes, setSizes] = useState<SizeDraft[]>([]);
  const [asked, setAsked] = useState(false);
  const taken = items.flatMap((item) => item.variant_attributes.size ?? []);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    setAsked(true);
    const ready = readSizes(sizes);
    if (ready) add.mutate(ready, { onSuccess: () => onClose(true) });
  }

  return (
    <form noValidate onSubmit={onSubmit} className="mt-3 space-y-4 border-t border-stone-100 pt-4">
      {taken.length === 0 && (
        <p className="rounded-lg bg-brand-50 px-3 py-2.5 text-sm text-pretty text-brand-900">
          {t("seller.sizes.replaces", { count: product.stock })}
        </p>
      )}
      <SizesField
        category={product.category_slug}
        value={sizes}
        taken={taken}
        asked={asked}
        onChange={setSizes}
      />
      <EditorEnd
        unchanged={false}
        error={add.error}
        saving={add.isPending}
        onCancel={() => onClose(false)}
      />
    </form>
  );
}
