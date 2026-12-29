import { Trans, useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { Shop } from "../../api/client";
import { districtName } from "../../lib/districtName";

/** Who a buyer deals with: the registered business, its tax number and how to reach it (R80). */
export function BusinessDetails({ shop }: { shop: Shop }) {
  const { t, i18n } = useTranslation();
  const district = shop.ships_from_district;
  const rows = [
    { label: t("shops.business.name"), value: shop.name, lang: "en" },
    ...(shop.pan_vat_number
      ? [
          {
            label: t("shops.business.pan"),
            value: t("shops.business.sample", { pan: shop.pan_vat_number }),
          },
        ]
      : []),
    ...(shop.vat_registered
      ? [{ label: t("shops.business.vat"), value: t("shops.business.vatYes") }]
      : []),
    ...(district
      ? [{ label: t("shops.business.district"), value: districtName(district, i18n.language) }]
      : []),
  ];
  return (
    <section aria-labelledby="shop-business" className="border-t border-stone-200 pt-4">
      <h2 id="shop-business" className="font-sans text-base font-semibold tracking-normal">
        {t("shops.business.title")}
      </h2>
      <dl className="grid gap-x-6 gap-y-3 pt-2 sm:grid-cols-2 sm:max-w-2xl">
        {rows.map((row) => (
          <div key={row.label}>
            <dt className="text-sm text-stone-600">{row.label}</dt>
            <dd lang={row.lang} className="font-medium">
              {row.value}
            </dd>
          </div>
        ))}
        <div className="sm:col-span-2">
          <dt className="text-sm text-stone-600">{t("shops.business.contact")}</dt>
          <dd>
            <Trans
              i18nKey="shops.business.reach"
              components={{ a: <Link to="/complaints" className="font-medium underline" /> }}
            />
          </dd>
        </div>
      </dl>
      <p className="pt-3 text-sm text-pretty text-stone-600">
        {t(shop.verified ? "catalog.verifiedNote" : "shops.business.unchecked")}
      </p>
    </section>
  );
}
