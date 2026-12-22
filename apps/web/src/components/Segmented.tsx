/** One choice out of a few, side by side (7 or 30 days, what a graph shows). They are radio
 *  buttons, so arrow keys and screen readers work as they do on any other choice. */
export function Segmented<T extends string | number>({
  name,
  legend,
  options,
  value,
  onChange,
  className = "",
}: {
  name: string;
  legend: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <fieldset
      className={`inline-flex rounded-xl border border-stone-300 bg-white p-0.5 ${className}`}
    >
      <legend className="sr-only">{legend}</legend>
      {options.map((option) => (
        <label
          key={option.value}
          className="relative inline-flex min-h-11 cursor-pointer items-center justify-center rounded-[0.625rem] px-4 text-center text-[0.95rem] font-medium text-stone-700 transition-colors duration-150 hover:text-stone-900 has-[:checked]:bg-brand-800 has-[:checked]:text-white has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-600 max-sm:flex-1"
        >
          <input
            type="radio"
            name={name}
            checked={value === option.value}
            onChange={() => onChange(option.value)}
            className="sr-only"
          />
          {option.label}
        </label>
      ))}
    </fieldset>
  );
}
