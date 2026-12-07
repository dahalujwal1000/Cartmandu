import { z } from "zod";

import type { AddressInput, QualityFlag } from "../../api/client";

// Mirrors the API's AddressInput rules. Messages are i18n keys.
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, "address.validation.tooLong")
    .transform((v) => v.replace(/\s+/g, " ") || null);

export const addressSchema = z.object({
  recipient_name: z.string().trim().min(2, "address.validation.name").max(80),
  phone: z
    .string()
    .transform((v) => v.replace(/[\s\-()]/g, "").replace(/^\+?977(?=9\d{9}$)/, ""))
    .pipe(z.string().regex(/^9\d{9}$/, "address.validation.phone")),
  province: z.string().min(1, "address.validation.province"),
  district: z.string().min(1, "address.validation.district"),
  municipality: z.string().trim().min(2, "address.validation.municipality").max(80),
  ward: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : Number(v)))
    .pipe(
      z
        .number()
        .int()
        .min(1, "address.validation.ward")
        .max(35, "address.validation.ward")
        .nullable(),
    ),
  tole: optionalText(80),
  landmark: optionalText(120),
});

/** The form keeps every field as text; the schema turns it into an AddressInput. */
export interface AddressFormValues {
  recipient_name: string;
  phone: string;
  province: string;
  district: string;
  municipality: string;
  ward: string;
  tole: string;
  landmark: string;
}

export const EMPTY_ADDRESS: AddressFormValues = {
  recipient_name: "",
  phone: "",
  province: "",
  district: "",
  municipality: "",
  ward: "",
  tole: "",
  landmark: "",
};

export function toFormValues(address: AddressInput): AddressFormValues {
  return {
    recipient_name: address.recipient_name,
    phone: address.phone,
    province: address.province,
    district: address.district,
    municipality: address.municipality,
    ward: address.ward != null ? String(address.ward) : "",
    tole: address.tole ?? "",
    landmark: address.landmark ?? "",
  };
}

/** Same rule as the API's quality check, so the form can warn before submitting. */
export function qualityFlags(values: AddressFormValues): QualityFlag[] {
  const flags: QualityFlag[] = [];
  const landmark = values.landmark.trim();
  if (!values.ward.trim()) flags.push("missing_ward");
  if (!values.tole.trim()) flags.push("missing_tole");
  if (!landmark) flags.push("missing_landmark");
  else if (landmark.length < 5) flags.push("short_landmark");
  return flags;
}
