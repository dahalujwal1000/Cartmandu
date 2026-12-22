import { useId, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

import type { SellerListing } from "../../api/client";
import { FormField } from "../../components/FormField";
import { formatNpr } from "../../lib/money";
import { useUpdateListings } from "./api";
import { EditorEnd } from "./EditorEnd";
import {
  sizeChanges,
  sizesForm,
  type SizesErrors,
  type SizesForm,
  type SizesText,
} from "./sizesForm";

/** All sizes of a product in one form: a price and delivery for all, and the stock of each. */
export function SizesEditor({
  items,
  onClose,
}: {
  items: SellerListing[];
  onClose: (saved: boolean) => void;
}) {
  const { t, i18n } = useTranslation();
  const update = useUpdateListings();
  const [start] = useState(() => sizesForm(items));
  const [form, setForm] = useState<SizesForm>(start);
  const [errors, setErrors] = useState<SizesErrors>({});
  const [unchanged, setUnchanged] = useState(false);
  const mrp = items[0]!.mrp_paisa;

  function set(change: Partial<SizesForm>) {
    setForm((current) => ({ ...current, ...change }));
    setUnchanged(false);
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const { changes, errors: problems, valid } = sizeChanges(items, form);
    setErrors(problems);
    setUnchanged(valid && changes.length === 0);
    if (valid && changes.length > 0) update.mutate(changes, { onSuccess: () => onClose(true) });
  }

  const field = (key: SizesText, hint?: string) => ({
    value: form[key],
    error: errors[key] && t(errors[key]),
    hint: start[key] === "" ? t("seller.products.differs") : hint,
    onChange: (event: { target: HTMLInputElement }) => set({ [key]: event.target.value }),
  });

  return (
    <form noValidate onSubmit={onSubmit} className="mt-3 space-y-4 border-t border-stone-100 pt-4">
      <StockPerSize
        items={items}
        values={form.stock}
        errors={errors.stock}
        onChange={(stock) => set({ stock })}
      />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <FormField
          label={t("seller.products.fields.price")}
          inputMode="decimal"
          {...field(
            "price_paisa",
            mrp !== null
              ? t("seller.products.mrpLimit", { amount: formatNpr(mrp, i18n.language) })
              : undefined,
          )}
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
      <div className="flex flex-wrap gap-x-6">
        <SharedCheckbox
          label={t("seller.products.fields.cod")}
          value={form.cod_available}
          onChange={(cod_available) => set({ cod_available })}
        />
        <SharedCheckbox
          label={t("seller.products.fields.visible")}
          value={form.is_active}
          onChange={(is_active) => set({ is_active })}
        />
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

function StockPerSize({
  items,
  values,
  errors = {},
  onChange,
}: {
  items: SellerListing[];
  values: Record<string, string>;
  errors?: Record<string, string>;
  onChange: (values: Record<string, string>) => void;
}) {
  const { t } = useTranslation();
  const errorId = useId();
  const problem = Object.values(errors)[0];
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-semibold text-stone-900">
        {t("seller.products.stockPerSize")}
      </legend>
      <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
        {items.map((item) => {
          const wrong = item.offer_id in errors;
          return (
            <FormField
              key={item.offer_id}
              label={Object.values(item.variant_attributes).join(" · ")}
              inputMode="numeric"
              value={values[item.offer_id]}
              aria-invalid={wrong || undefined}
              aria-describedby={wrong ? errorId : undefined}
              onChange={(event) => onChange({ ...values, [item.offer_id]: event.target.value })}
            />
          );
        })}
      </div>
      {problem && (
        <p id={errorId} className="text-sm text-red-700">
          {t(problem)}
        </p>
      )}
    </fieldset>
  );
}

/** Half ticked while the sizes differ; a click sets it for all of them. */
function SharedCheckbox({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean | null;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex min-h-11 items-center gap-2.5">
      <input
        type="checkbox"
        checked={value ?? false}
        ref={(node) => {
          if (node) node.indeterminate = value === null;
        }}
        onChange={(event) => onChange(event.target.checked)}
      />
      {label}
    </label>
  );
}
