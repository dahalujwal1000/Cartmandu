/**
 * An on/off switch for something that runs or rests (a campaign, a sale). It is a button with
 * role="switch", so it says "on" or "off" to a screen reader; the track is 44px wide for touch.
 */
export function Switch({
  checked,
  label,
  disabled,
  onChange,
}: {
  checked: boolean;
  /** What turning it on does, for example "Show Kettles for winter". */
  label: string;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="group inline-flex min-h-11 min-w-11 items-center justify-center rounded-full disabled:opacity-50"
    >
      <span
        className={`relative inline-block h-6 w-11 rounded-full transition-colors duration-200 motion-reduce:transition-none ${
          checked ? "bg-juniper-600" : "bg-stone-300 group-hover:bg-stone-400"
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200 ease-out motion-reduce:transition-none ${
            checked ? "translate-x-5" : ""
          }`}
        />
      </span>
    </button>
  );
}
