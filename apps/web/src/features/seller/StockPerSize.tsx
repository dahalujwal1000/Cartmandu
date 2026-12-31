import { useId } from "react";
import { useTranslation } from "react-i18next";

import { FormField } from "../../components/FormField";
import { sizeName } from "../../lib/options";

export interface SizeRow {
  id: string;
  size: string;
  stock: string;
}

/** A field per size. One message under them says what is wrong with the marked ones. */
export function StockPerSize({
  rows,
  wrong,
  onChange,
}: {
  rows: SizeRow[];
  wrong: ReadonlySet<string>;
  onChange: (id: string, stock: string) => void;
}) {
  const { t } = useTranslation();
  const errorId = useId();
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-semibold text-stone-900">
        {t("seller.products.stockPerSize")}
      </legend>
      <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
        {rows.map(({ id, size, stock }) => (
          <FormField
            key={id}
            label={sizeName(size, t)}
            inputMode="numeric"
            value={stock}
            aria-invalid={wrong.has(id) || undefined}
            aria-describedby={wrong.has(id) ? errorId : undefined}
            onChange={(event) => onChange(id, event.target.value)}
          />
        ))}
      </div>
      {wrong.size > 0 && (
        <p id={errorId} className="text-sm text-red-700">
          {t("seller.products.validation.stock")}
        </p>
      )}
    </fieldset>
  );
}
