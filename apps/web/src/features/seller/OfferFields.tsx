import type { ChangeEvent, ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { FormField } from "../../components/FormField";

type TextKey = "price_paisa" | "delivery_fee_paisa" | "delivery_days_min" | "delivery_days_max";
type TextField = {
  value: string;
  error: string | undefined;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
};

/** What a seller says about every new offer: its price and how it is delivered. */
export function OfferFields({
  text,
  priceHint,
  cod,
  onCod,
  children,
}: {
  text: (key: TextKey) => TextField;
  priceHint?: string;
  cod: boolean;
  onCod: (cod: boolean) => void;
  /** Stands right after the price. */
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <>
      <div className={`grid grid-cols-2 gap-4 ${children ? "sm:grid-cols-3" : ""}`}>
        <FormField
          label={t("seller.products.fields.price")}
          inputMode="decimal"
          hint={priceHint}
          {...text("price_paisa")}
        />
        {children}
        <FormField
          label={t("seller.products.fields.deliveryFee")}
          inputMode="decimal"
          {...text("delivery_fee_paisa")}
        />
        <FormField
          label={t("seller.products.fields.daysMin")}
          inputMode="numeric"
          {...text("delivery_days_min")}
        />
        <FormField
          label={t("seller.products.fields.daysMax")}
          inputMode="numeric"
          {...text("delivery_days_max")}
        />
      </div>
      <label className="flex min-h-11 items-center gap-2.5">
        <input type="checkbox" checked={cod} onChange={(event) => onCod(event.target.checked)} />
        {t("seller.products.fields.cod")}
      </label>
    </>
  );
}
