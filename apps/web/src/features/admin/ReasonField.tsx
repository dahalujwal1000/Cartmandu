import { useId } from "react";
import { useTranslation } from "react-i18next";

export const REASON_MIN = 5;
export const REASON_MAX = 500;

/** The reason an admin gives for a decision: required, kept in the audit log. */
export function ReasonField({
  label,
  hint,
  value,
  invalid,
  onChange,
}: {
  label: string;
  hint: string;
  value: string;
  invalid: boolean;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      <textarea
        id={id}
        rows={3}
        maxLength={REASON_MAX}
        value={value}
        aria-invalid={invalid || undefined}
        aria-describedby={`${id}-hint`}
        onChange={(event) => onChange(event.target.value)}
        className="field py-2"
      />
      <p
        id={`${id}-hint`}
        className={invalid ? "text-sm font-medium text-red-700" : "text-xs text-stone-500"}
      >
        {invalid ? t("admin.errors.reasonShort", { min: REASON_MIN }) : hint}
      </p>
    </div>
  );
}
