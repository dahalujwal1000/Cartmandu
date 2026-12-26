import { type ChangeEvent, type FormEvent, type ReactNode, useId, useState } from "react";
import { useTranslation } from "react-i18next";

import type { AddressInput } from "../../api/client";
import { FormField } from "../../components/FormField";
import { moveTo } from "../../lib/moveTo";
import { fieldErrors, type FieldErrors } from "../auth/schemas";
import { useLocations } from "./api";
import {
  addressSchema,
  type AddressFormValues,
  EMPTY_ADDRESS,
  qualityFlags,
} from "./addressSchema";
import { DistrictSelect } from "./DistrictSelect";
import { QualityHints } from "./QualityHints";

interface AddressFormProps {
  initial?: AddressFormValues;
  submitLabel: string;
  busy?: boolean;
  /** Extra controls above the submit button, e.g. "save this address". */
  extra?: ReactNode;
  onSubmit: (address: AddressInput) => void;
  onCancel?: () => void;
  /** Called on every edit, e.g. so checkout can drop a quote for the old address. */
  onEdit?: () => void;
}

/** Nepali landmark address: province → district → municipality → ward → Tole → landmark. */
export function AddressForm({
  initial = EMPTY_ADDRESS,
  submitLabel,
  busy,
  extra,
  onSubmit,
  onCancel,
  onEdit,
}: AddressFormProps) {
  const { t, i18n } = useTranslation();
  const locations = useLocations();
  const [values, setValues] = useState(initial);
  const [touched, setTouched] = useState(false);
  const id = useId();
  const fieldId = (field: keyof AddressFormValues) => `${id}-${field}`;

  // After the first try the messages follow the values, so one goes away once its field is right.
  const checked = touched ? addressSchema.safeParse(values) : undefined;
  const errors: FieldErrors<AddressFormValues> = checked?.error ? fieldErrors(checked.error) : {};

  const set = (field: keyof AddressFormValues) => (value: string) => {
    setValues((v) => ({ ...v, [field]: value }));
    onEdit?.();
  };

  function submit(event: FormEvent) {
    event.preventDefault();
    setTouched(true);
    const parsed = addressSchema.safeParse(values);
    if (parsed.success) {
      onSubmit(parsed.data);
      return;
    }
    // The schema lists the fields in the order of the form, so the first issue is the first field.
    const [first] = parsed.error.issues;
    moveTo(document.getElementById(`${id}-${String(first?.path[0])}`), "center");
  }

  const err = (field: keyof AddressFormValues) => {
    const key = errors[field];
    return key ? t(key) : undefined;
  };
  const text = (field: keyof AddressFormValues) => ({
    id: fieldId(field),
    value: values[field],
    error: err(field),
    onChange: (e: ChangeEvent<HTMLInputElement>) => set(field)(e.target.value),
  });
  const list = (field: "province" | "district") => ({
    id: fieldId(field),
    value: values[field],
    "aria-invalid": errors[field] ? true : undefined,
    "aria-describedby": errors[field] ? `${fieldId(field)}-error` : undefined,
    className: "field",
  });
  const provinceLabel = (p: { name_en: string; name_ne: string }) =>
    i18n.language.startsWith("ne") ? p.name_ne : p.name_en;

  return (
    <form noValidate onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          label={t("address.fields.recipient")}
          autoComplete="name"
          enterKeyHint="next"
          {...text("recipient_name")}
        />
        <FormField
          label={t("address.fields.phone")}
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          enterKeyHint="next"
          placeholder="98XXXXXXXX"
          {...text("phone")}
        />

        <div className="space-y-1">
          <label htmlFor={fieldId("province")} className="block text-sm font-medium">
            {t("address.fields.province")}
          </label>
          <select
            {...list("province")}
            autoComplete="address-level1"
            disabled={locations.isPending}
            onChange={(e) => {
              setValues((v) => ({ ...v, province: e.target.value, district: "" }));
              onEdit?.();
            }}
          >
            <option value="">{t("address.chooseProvince")}</option>
            {(locations.data?.provinces ?? []).map((p) => (
              <option key={p.name_en} value={p.name_en}>
                {provinceLabel(p)}
              </option>
            ))}
          </select>
          {errors.province && (
            <p id={`${fieldId("province")}-error`} className="text-sm text-red-700">
              {t(errors.province)}
            </p>
          )}
        </div>

        <div className="space-y-1">
          <label htmlFor={fieldId("district")} className="block text-sm font-medium">
            {t("address.fields.district")}
          </label>
          <DistrictSelect
            {...list("district")}
            autoComplete="address-level2"
            province={values.province || "__none__"}
            disabled={!values.province}
            placeholder={
              values.province ? t("delivery.chooseDistrict") : t("address.provinceFirst")
            }
            onChange={(e) => set("district")(e.target.value)}
          />
          {errors.district && (
            <p id={`${fieldId("district")}-error`} className="text-sm text-red-700">
              {t(errors.district)}
            </p>
          )}
        </div>

        <FormField
          label={t("address.fields.municipality")}
          hint={t("address.hints.municipality")}
          autoComplete="address-level3"
          enterKeyHint="next"
          {...text("municipality")}
        />
        <FormField
          label={t("address.fields.ward")}
          type="number"
          inputMode="numeric"
          min={1}
          max={35}
          autoComplete="off"
          enterKeyHint="next"
          {...text("ward")}
        />
        <FormField
          label={t("address.fields.tole")}
          hint={t("address.hints.tole")}
          autoComplete="address-line1"
          enterKeyHint="next"
          {...text("tole")}
        />
        <FormField
          label={t("address.fields.landmark")}
          hint={t("address.hints.landmark")}
          autoComplete="address-line2"
          enterKeyHint="done"
          {...text("landmark")}
        />
      </div>

      {touched && <QualityHints flags={qualityFlags(values)} />}
      {extra}

      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={busy} className="btn-primary max-sm:flex-1">
          {submitLabel}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className="btn-secondary">
            {t("address.cancel")}
          </button>
        )}
      </div>
    </form>
  );
}
