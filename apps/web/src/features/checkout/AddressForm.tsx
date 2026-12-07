import { type FormEvent, type ReactNode, useId, useState } from "react";
import { useTranslation } from "react-i18next";

import type { AddressInput } from "../../api/client";
import { FormField } from "../../components/FormField";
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

const SELECT =
  "w-full rounded-md border border-stone-300 bg-white px-3 py-2 focus:outline-2 focus:outline-brand-600 aria-[invalid=true]:border-red-600";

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
  const [errors, setErrors] = useState<FieldErrors<AddressFormValues>>({});
  const [touched, setTouched] = useState(false);
  const id = useId();

  const set = (field: keyof AddressFormValues) => (value: string) => {
    setValues((v) => ({ ...v, [field]: value }));
    onEdit?.();
  };

  function submit(event: FormEvent) {
    event.preventDefault();
    setTouched(true);
    const parsed = addressSchema.safeParse(values);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error) as FieldErrors<AddressFormValues>);
      return;
    }
    setErrors({});
    onSubmit(parsed.data);
  }

  const err = (field: keyof AddressFormValues) => {
    const key = errors[field];
    return key ? t(key) : undefined;
  };
  const provinceLabel = (p: { name_en: string; name_ne: string }) =>
    i18n.language.startsWith("ne") ? p.name_ne : p.name_en;

  return (
    <form noValidate onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          label={t("address.fields.recipient")}
          autoComplete="name"
          value={values.recipient_name}
          error={err("recipient_name")}
          onChange={(e) => set("recipient_name")(e.target.value)}
        />
        <FormField
          label={t("address.fields.phone")}
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          placeholder="98XXXXXXXX"
          value={values.phone}
          error={err("phone")}
          onChange={(e) => set("phone")(e.target.value)}
        />

        <div className="space-y-1">
          <label htmlFor={`${id}-province`} className="block text-sm font-medium">
            {t("address.fields.province")}
          </label>
          <select
            id={`${id}-province`}
            value={values.province}
            aria-invalid={errors.province ? true : undefined}
            disabled={locations.isPending}
            onChange={(e) => {
              setValues((v) => ({ ...v, province: e.target.value, district: "" }));
              onEdit?.();
            }}
            className={SELECT}
          >
            <option value="">{t("address.chooseProvince")}</option>
            {(locations.data?.provinces ?? []).map((p) => (
              <option key={p.name_en} value={p.name_en}>
                {provinceLabel(p)}
              </option>
            ))}
          </select>
          {errors.province && <p className="text-sm text-red-700">{t(errors.province)}</p>}
        </div>

        <div className="space-y-1">
          <label htmlFor={`${id}-district`} className="block text-sm font-medium">
            {t("address.fields.district")}
          </label>
          <DistrictSelect
            id={`${id}-district`}
            province={values.province || "__none__"}
            disabled={!values.province}
            value={values.district}
            aria-invalid={errors.district ? true : undefined}
            placeholder={
              values.province ? t("delivery.chooseDistrict") : t("address.provinceFirst")
            }
            onChange={(e) => set("district")(e.target.value)}
            className={SELECT}
          />
          {errors.district && <p className="text-sm text-red-700">{t(errors.district)}</p>}
        </div>

        <FormField
          label={t("address.fields.municipality")}
          hint={t("address.hints.municipality")}
          value={values.municipality}
          error={err("municipality")}
          onChange={(e) => set("municipality")(e.target.value)}
        />
        <FormField
          label={t("address.fields.ward")}
          type="number"
          inputMode="numeric"
          min={1}
          max={35}
          value={values.ward}
          error={err("ward")}
          onChange={(e) => set("ward")(e.target.value)}
        />
        <FormField
          label={t("address.fields.tole")}
          hint={t("address.hints.tole")}
          value={values.tole}
          error={err("tole")}
          onChange={(e) => set("tole")(e.target.value)}
        />
        <FormField
          label={t("address.fields.landmark")}
          hint={t("address.hints.landmark")}
          value={values.landmark}
          error={err("landmark")}
          onChange={(e) => set("landmark")(e.target.value)}
        />
      </div>

      {touched && <QualityHints flags={qualityFlags(values)} />}
      {extra}

      <div className="flex flex-wrap gap-3">
        <button
          type="submit"
          disabled={busy}
          className="rounded-md bg-brand-700 px-4 py-2 font-medium text-white hover:bg-brand-900 disabled:opacity-60"
        >
          {submitLabel}
        </button>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-md border border-stone-300 px-4 py-2 font-medium hover:bg-stone-50"
          >
            {t("address.cancel")}
          </button>
        )}
      </div>
    </form>
  );
}
