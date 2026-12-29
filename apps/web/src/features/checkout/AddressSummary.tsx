import { useTranslation } from "react-i18next";

import type { AddressInput } from "../../api/client";
import { districtName } from "../../lib/districtName";

/** One address, written the way a rider reads it: from the door outwards. */
export function AddressSummary({
  address,
  showContact = true,
}: {
  address: AddressInput;
  showContact?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const place = [
    address.tole,
    address.ward != null
      ? t("address.municipalityWard", { municipality: address.municipality, ward: address.ward })
      : address.municipality,
    districtName(address.district, i18n.language),
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <span className="block space-y-0.5 text-sm">
      {showContact && (
        <span className="block font-medium text-stone-900">
          {address.recipient_name} · {address.phone}
        </span>
      )}
      <span className="block text-stone-700">{place}</span>
      {address.landmark && (
        <span className="block text-stone-600">
          {t("address.near", { landmark: address.landmark })}
        </span>
      )}
    </span>
  );
}
