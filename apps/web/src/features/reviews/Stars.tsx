/** Five stars, filled to `value` (halves rounded to the nearest half). */
export function Stars({
  value,
  label,
  size = "md",
}: {
  value: number;
  label: string;
  size?: "sm" | "md";
}) {
  const rounded = Math.round(value * 2) / 2;
  const box = size === "sm" ? "h-4 w-4" : "h-5 w-5";
  return (
    <span role="img" aria-label={label} className="inline-flex text-brass-700">
      {[1, 2, 3, 4, 5].map((n) => {
        const fill = rounded >= n ? 1 : rounded >= n - 0.5 ? 0.5 : 0;
        return (
          <svg key={n} viewBox="0 0 20 20" className={box} aria-hidden="true">
            <defs>
              <linearGradient id={`star-${n}-${fill}`}>
                <stop offset={`${fill * 100}%`} stopColor="currentColor" />
                <stop offset={`${fill * 100}%`} stopColor="#d6d3d1" />
              </linearGradient>
            </defs>
            <path
              d="M10 1.8l2.5 5.2 5.7.8-4.1 4 1 5.6L10 14.7l-5.1 2.7 1-5.6-4.1-4 5.7-.8z"
              fill={`url(#star-${n}-${fill})`}
            />
          </svg>
        );
      })}
    </span>
  );
}
