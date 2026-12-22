import { useState, type ChangeEvent, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

import type { OfferUpdate, SellerListing } from "../../api/client";
import { FormField } from "../../components/FormField";
import { formatNpr, nprInput } from "../../lib/money";
import { fieldErrors, type FieldErrors } from "../auth/schemas";
import { useUpdateListing } from "./api";
import { EditorEnd } from "./EditorEnd";
import { offerEditSchema, type OfferEditForm } from "./schemas";

function initialForm(item: SellerListing): OfferEditForm {
  return {
    price_paisa: nprInput(item.price_paisa),
    stock: String(item.stock),
    delivery_fee_paisa: nprInput(item.delivery_fee_paisa),
    delivery_days_min: String(item.delivery_days_min),
    delivery_days_max: String(item.delivery_days_max),
    cod_available: item.cod_available,
    is_active: item.is_active,
  };
}

/** Edits price, stock, delivery and visibility in place; only changed fields are sent. */
export function ListingEditor({
  item,
  onClose,
  onDivide,
}: {
  item: SellerListing;
  onClose: (saved: boolean) => void;
  /** For the seller's own product without sizes: give it some. */
  onDivide?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const update = useUpdateListing();
  const [form, setForm] = useState<OfferEditForm>(() => initialForm(item));
  const [errors, setErrors] = useState<FieldErrors<OfferEditForm>>({});
  const [unchanged, setUnchanged] = useState(false);

  function set<K extends keyof OfferEditForm>(key: K, value: OfferEditForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    setUnchanged(false);
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const parsed = offerEditSchema.safeParse(form);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    const next = parsed.data;
    const changes: OfferUpdate = {};
    for (const key of Object.keys(next) as (keyof typeof next)[]) {
      if (next[key] !== item[key]) Object.assign(changes, { [key]: next[key] });
    }
    // The MRP rule applies to a new price only, as on the server.
    if (
      changes.price_paisa != null &&
      item.mrp_paisa !== null &&
      changes.price_paisa > item.mrp_paisa
    ) {
      setErrors({ price_paisa: "seller.products.validation.priceAboveMrp" });
      return;
    }
    setErrors({});
    if (Object.keys(changes).length === 0) {
      setUnchanged(true);
      return;
    }
    update.mutate({ offerId: item.offer_id, changes }, { onSuccess: () => onClose(true) });
  }

  const field = (key: keyof OfferEditForm) => ({
    value: form[key] as string,
    error: errors[key] && t(errors[key]!),
    onChange: (event: ChangeEvent<HTMLInputElement>) => set(key, event.target.value),
  });

  return (
    <form noValidate onSubmit={onSubmit} className="mt-3 space-y-4 border-t border-stone-100 pt-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <FormField
          label={t("seller.products.fields.price")}
          inputMode="decimal"
          hint={
            item.mrp_paisa !== null
              ? t("seller.products.mrpLimit", { amount: formatNpr(item.mrp_paisa, i18n.language) })
              : undefined
          }
          {...field("price_paisa")}
        />
        <FormField
          label={t("seller.products.fields.stock")}
          inputMode="numeric"
          {...field("stock")}
        />
        <FormField
          label={t("seller.products.fields.deliveryFee")}
          inputMode="decimal"
          {...field("delivery_fee_paisa")}
        />
        <FormField
          label={t("seller.products.fields.daysMin")}
          inputMode="numeric"
          {...field("delivery_days_min")}
        />
        <FormField
          label={t("seller.products.fields.daysMax")}
          inputMode="numeric"
          {...field("delivery_days_max")}
        />
      </div>
      {onDivide && (
        <button type="button" onClick={onDivide} className="btn-secondary">
          {t("seller.sizes.divide")}
        </button>
      )}
      <div className="flex flex-wrap gap-x-6">
        <label className="flex min-h-11 items-center gap-2.5">
          <input
            type="checkbox"
            checked={form.cod_available}
            onChange={(event) => set("cod_available", event.target.checked)}
          />
          {t("seller.products.fields.cod")}
        </label>
        <label className="flex min-h-11 items-center gap-2.5">
          <input
            type="checkbox"
            checked={form.is_active}
            onChange={(event) => set("is_active", event.target.checked)}
          />
          {t("seller.products.fields.visible")}
        </label>
      </div>
      <EditorEnd
        unchanged={unchanged}
        error={update.error}
        saving={update.isPending}
        onCancel={() => onClose(false)}
      />
    </form>
  );
}
