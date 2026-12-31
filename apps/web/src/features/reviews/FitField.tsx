import { useId } from "react";
import { useTranslation } from "react-i18next";

import type { Fit } from "../../api/client";
import { sizeName } from "../../lib/options";

const ANSWERS: Fit[] = ["small", "right", "large"];

type Props = { size: string; value: Fit | null; onChange: (fit: Fit | null) => void };

/** "How did EU 42 fit?", optional: a second press on the chosen answer takes it back. */
export function FitField({ size, value, onChange }: Props) {
  const { t } = useTranslation();
  const name = useId();
  return (
    <fieldset>
      <legend className="mb-1 text-sm font-medium text-stone-800">
        {t("reviews.fit.ask", { size: sizeName(size, t) })}{" "}
        <span className="font-normal text-stone-500">{t("reviews.optional")}</span>
      </legend>
      <div className="flex flex-wrap gap-2">
        {ANSWERS.map((fit) => (
          <label key={fit} className="option">
            <input
              type="radio"
              name={name}
              checked={value === fit}
              onChange={() => onChange(fit)}
              onClick={() => value === fit && onChange(null)}
              className="sr-only"
            />
            {t(`reviews.fit.${fit}`)}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
