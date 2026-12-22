import { useId } from "react";
import { useTranslation } from "react-i18next";

import type { Category } from "../../api/client";
import { categoryName, useCategories } from "../catalog/api";

/** Leaf categories grouped under their parent; a parent without children is offered itself. */
export function CategorySelect({
  value,
  error,
  onChange,
}: {
  value: string;
  error?: string;
  onChange: (value: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const categories = useCategories();
  const name = (c: Category) => categoryName(c, i18n.language);

  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-sm font-medium">
        {t("seller.products.fields.category")}
      </label>
      <select
        id={id}
        value={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={(event) => onChange(event.target.value)}
        className="field"
      >
        <option value="">{t("seller.newProduct.chooseCategory")}</option>
        {(categories.data ?? []).map((parent) =>
          !parent.children?.length ? (
            <option key={parent.slug} value={parent.slug}>
              {name(parent)}
            </option>
          ) : (
            <optgroup key={parent.slug} label={name(parent)}>
              {parent.children.map((child) => (
                <option key={child.slug} value={child.slug}>
                  {name(child)}
                </option>
              ))}
            </optgroup>
          ),
        )}
      </select>
      {error && (
        <p id={`${id}-error`} className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
