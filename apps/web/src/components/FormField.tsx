import { useId, type InputHTMLAttributes } from "react";

interface FormFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  leadingText?: string;
  error?: string;
  hint?: string;
}

/** Labelled input with an accessible error message. */
export function FormField({
  id: givenId,
  label,
  error,
  hint,
  leadingText,
  ...input
}: FormFieldProps) {
  const generatedId = useId();
  const id = givenId ?? generatedId;
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;

  const control = (
    <input
      id={id}
      aria-invalid={error ? true : undefined}
      aria-describedby={describedBy}
      className="field"
      {...input}
    />
  );
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      {leadingText ? (
        <div className="relative">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-px left-px flex w-14 items-center justify-center rounded-l-lg border-r border-stone-200 bg-stone-50 text-sm text-stone-700"
          >
            {leadingText}
          </span>
          {control}
        </div>
      ) : (
        control
      )}
      {hint && !error && (
        <p id={`${id}-hint`} className="text-xs text-stone-500">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
