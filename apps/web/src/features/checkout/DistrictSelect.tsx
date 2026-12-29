import { type SelectHTMLAttributes } from "react";
import { useTranslation } from "react-i18next";

import { districtName } from "../../lib/districtName";
import { useLocations } from "./api";

interface DistrictSelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, "children"> {
  /** Limit to one province's districts (address form); otherwise all, grouped by province. */
  province?: string;
  placeholder: string;
}

/** A district picker fed by GET /locations. */
export function DistrictSelect({ province, placeholder, ...select }: DistrictSelectProps) {
  const { i18n } = useTranslation();
  const lang = i18n.language;
  const locations = useLocations();
  const provinces = (locations.data?.provinces ?? []).filter(
    (p) => !province || p.name_en === province,
  );
  const label = (p: { name_en: string; name_ne: string }) =>
    lang.startsWith("ne") ? p.name_ne : p.name_en;
  const options = (districts: string[]) =>
    districts
      .map((d) => [d, districtName(d, lang)] as const)
      .sort(([, a], [, b]) => a.localeCompare(b, lang))
      .map(([d, name]) => (
        <option key={d} value={d}>
          {name}
        </option>
      ));

  return (
    <select disabled={locations.isPending || select.disabled} {...select}>
      <option value="">{placeholder}</option>
      {province
        ? options(provinces.flatMap((p) => p.districts))
        : provinces.map((p) => (
            <optgroup key={p.name_en} label={label(p)}>
              {options(p.districts)}
            </optgroup>
          ))}
    </select>
  );
}
