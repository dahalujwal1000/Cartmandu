import { useState, type ChangeEvent, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

import type { ProductDetail, ProductDetailsUpdate, SellerListing } from "../../api/client";
import { FormField } from "../../components/FormField";
import { nprInput } from "../../lib/money";
import { fieldErrors, type FieldErrors } from "../auth/schemas";
import { useProduct } from "../catalog/api";
import { useChangeDetails } from "./api";
import { EditorEnd } from "./EditorEnd";
import { sellerErrorKey } from "./errors";
import { ProductFields } from "./ProductFields";
import { type DetailsForm, detailsSchema } from "./schemas";

type Start = "name_ne" | "description";
type Props = {
  item: SellerListing;
  /** The field to begin with. */
  start?: Start;
  onClose: (saved: boolean) => void;
};

/** Corrects a product that the seller added: its names, brand, description and MRP. */
export function DetailsEditor({ item, start, onClose }: Props) {
  const { t } = useTranslation();
  const product = useProduct(item.product_slug);
  return (
    <div className="mt-3 border-t border-stone-100 pt-4">
      {product.isPending && <p role="status">{t("common.loading")}</p>}
      {product.isError && <p role="alert">{t(sellerErrorKey(product.error))}</p>}
      {product.data && (
        <Details product={product.data} offerId={item.offer_id} start={start} onClose={onClose} />
      )}
    </div>
  );
}

function Details({
  product,
  offerId,
  start,
  onClose,
}: {
  product: ProductDetail;
  offerId: string;
  start?: Start;
  onClose: (saved: boolean) => void;
}) {
  const { t } = useTranslation();
  const save = useChangeDetails(offerId, product.slug);
  const [form, setForm] = useState<DetailsForm>(() => ({
    name_en: product.name_en,
    name_ne: product.name_ne ?? "",
    brand: product.brand ?? "",
    description: product.description ?? "",
    mrp_paisa: product.mrp_paisa === null ? "" : nprInput(product.mrp_paisa),
  }));
  const [errors, setErrors] = useState<FieldErrors<DetailsForm>>({});
  const [unchanged, setUnchanged] = useState(false);

  const set = (key: keyof DetailsForm) => (value: string) => {
    setForm((now) => ({ ...now, [key]: value }));
    setUnchanged(false);
  };
  const text = (key: keyof DetailsForm) => ({
    value: form[key],
    error: errors[key] && t(errors[key]),
    onChange: (event: ChangeEvent<HTMLInputElement>) => set(key)(event.target.value),
  });

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const parsed = detailsSchema.safeParse(form);
    setErrors(parsed.success ? {} : fieldErrors(parsed.error));
    if (!parsed.success) return;
    const changes: ProductDetailsUpdate = {};
    for (const key of Object.keys(parsed.data) as (keyof DetailsForm)[]) {
      if (parsed.data[key] !== product[key]) Object.assign(changes, { [key]: parsed.data[key] });
    }
    if (Object.keys(changes).length === 0) setUnchanged(true);
    else save.mutate(changes, { onSuccess: () => onClose(true) });
  }

  return (
    <form noValidate onSubmit={onSubmit} className="max-w-2xl space-y-4">
      <ProductFields
        text={text}
        start={start}
        nameFixed={(product.rating_count ?? 0) > 0}
        description={form.description}
        onDescription={set("description")}
      >
        <FormField
          label={t("seller.products.fields.mrpOptional")}
          inputMode="decimal"
          hint={t("seller.newProduct.mrpHint")}
          {...text("mrp_paisa")}
        />
      </ProductFields>
      <EditorEnd
        unchanged={unchanged}
        error={save.error}
        saving={save.isPending}
        onCancel={() => onClose(false)}
      />
    </form>
  );
}
