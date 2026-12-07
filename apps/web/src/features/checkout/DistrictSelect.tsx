import { type SelectHTMLAttributes } from "react";
import { useTranslation } from "react-i18next";

import { useLocations } from "./api";

interface DistrictSelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, "children"> {
  /** Limit to one province's districts (address form); otherwise all, grouped by province. */
  province?: string;
  placeholder: string;
}

/** A district picker fed by GET /locations. */
export function DistrictSelect({ province, placeholder, ...select }: DistrictSelectProps) {
  const { i18n } = useTranslation();
  const locations = useLocations();
  const provinces = (locations.data?.provinces ?? []).filter(
    (p) => !province || p.name_en === province,
  );
  const label = (p: { name_en: string; name_ne: string }) =>
    i18n.language.startsWith("ne") ? p.name_ne : p.name_en;

  return (
    <select disabled={locations.isPending || select.disabled} {...select}>
      <option value="">{placeholder}</option>
      {province
        ? provinces
            .flatMap((p) => p.districts)
            .map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))
        : provinces.map((p) => (
            <optgroup key={p.name_en} label={label(p)}>
              {p.districts.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </optgroup>
          ))}
    </select>
  );
}
