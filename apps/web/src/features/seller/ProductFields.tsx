import { useId, type ChangeEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { FormField } from "../../components/FormField";

type TextKey = "name_en" | "name_ne" | "brand";
type TextField = {
  value: string;
  error: string | undefined;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
};

/** What buyers read about a product, whoever they buy it from. */
export function ProductFields({
  text,
  nameId,
  similar,
  start,
  nameFixed = false,
  description,
  onDescription,
  children,
}: {
  text: (key: TextKey) => TextField;
  nameId?: string;
  /** Under the name: what the shop has already. */
  similar?: ReactNode;
  /** The field to begin with. */
  start?: "name_ne" | "description";
  /** Buyers have reviewed it under this name. */
  nameFixed?: boolean;
  description: string;
  onDescription: (description: string) => void;
  /** Stands beside the brand. */
  children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <>
      <FormField
        id={nameId}
        label={t("seller.products.fields.nameEn")}
        lang="en"
        disabled={nameFixed}
        hint={nameFixed ? t("seller.details.nameFixed") : undefined}
        {...text("name_en")}
      />
      {similar}
      <FormField
        label={t("seller.products.fields.nameNe")}
        lang="ne"
        autoFocus={start === "name_ne"}
        {...text("name_ne")}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label={t("seller.products.fields.brand")} {...text("brand")} />
        {children}
      </div>
      <Description
        value={description}
        autoFocus={start === "description"}
        onChange={onDescription}
      />
    </>
  );
}

function Description({
  value,
  autoFocus,
  onChange,
}: {
  value: string;
  autoFocus: boolean;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-sm font-medium">
        {t("seller.products.fields.description")}
      </label>
      <textarea
        id={id}
        lang="en"
        rows={4}
        maxLength={4000}
        autoFocus={autoFocus}
        value={value}
        aria-describedby={`${id}-hint`}
        onChange={(event) => onChange(event.target.value)}
        className="field py-2"
      />
      <p id={`${id}-hint`} className="text-xs text-stone-500">
        {t("seller.newProduct.descriptionHint")}
      </p>
    </div>
  );
}
