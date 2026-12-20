import { useTranslation } from "react-i18next";
export function AuthHeading({
  id,
  heading: Heading,
  title,
  subtitle,
}: {
  id: string;
  heading: "h1" | "h2";
  title: string;
  subtitle: string;
}) {
  return (
    <div>
      <Heading
        id={id}
        tabIndex={-1}
        className="font-display text-[1.85rem] leading-[1.15] font-semibold tracking-[-0.015em] text-stone-900 outline-none sm:text-[2.1rem]"
      >
        {title}
      </Heading>
      <p className="mt-1.5 text-base text-stone-600">{subtitle}</p>
    </div>
  );
}
export function Choice<T extends string>({
  name,
  legend,
  options,
  value,
  onChange,
}: {
  name: string;
  legend: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className="grid grid-cols-2 gap-1 rounded-[14px] bg-stone-200/70 p-1">
      <legend className="sr-only">{legend}</legend>
      {options.map((option) => (
        <label key={option.value} className="relative block">
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={value === option.value}
            onChange={() => onChange(option.value)}
            className="peer absolute inset-0 m-0 h-full w-full cursor-pointer opacity-0"
          />
          <span className="flex min-h-11 items-center justify-center rounded-[10px] text-[0.9375rem] font-semibold text-stone-600 peer-checked:bg-white peer-checked:text-stone-900 peer-checked:shadow-[0_1px_3px_rgba(28,25,23,0.16)] peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand-700">
            {option.label}
          </span>
        </label>
      ))}
    </fieldset>
  );
}
export function ProviderDivider() {
  const { t } = useTranslation();
  return (
    <p className="flex items-center gap-3 text-sm text-stone-600 before:h-px before:flex-1 before:bg-stone-200 after:h-px after:flex-1 after:bg-stone-200">
      {t("auth.panel.orContinue")}
    </p>
  );
}
