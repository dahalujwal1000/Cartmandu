import { useId } from "react";

/** A strip in the diamonds of Dhaka cloth, drawn in the text colour with gold hearts. Decoration
 *  only (DESIGN.md, The Dhaka band): the sign-in panel, the footer and pages with nothing on
 *  them. `quiet`: without the gold. */
export function DhakaBand({
  className = "",
  size = 24,
  quiet = false,
}: {
  className?: string;
  size?: number;
  quiet?: boolean;
}) {
  const id = useId();
  return (
    <svg aria-hidden="true" className={`block w-full shrink-0 ${className}`}>
      <defs>
        <pattern
          id={id}
          width="44"
          height="44"
          patternUnits="userSpaceOnUse"
          patternTransform={`scale(${size / 44})`}
        >
          <path
            d="M22 3L41 22 22 41 3 22z"
            fill="none"
            stroke="currentColor"
            strokeOpacity={quiet ? 0.18 : 0.55}
            strokeWidth={quiet ? 1.5 : 2.5}
          />
          <path d="M22 13l9 9-9 9-9-9z" fill="currentColor" fillOpacity={quiet ? 0.09 : 0.85} />
          <circle
            cx="22"
            cy="22"
            r={quiet ? 2.2 : 3.4}
            className={quiet ? "" : "fill-brass-400"}
            fill="currentColor"
            fillOpacity={quiet ? 0.4 : 1}
          />
          {[0, 44].flatMap((x) =>
            [0, 44].map((y) => (
              <circle
                key={`${x}-${y}`}
                cx={x}
                cy={y}
                r={quiet ? 2.2 : 5}
                fill="currentColor"
                fillOpacity={quiet ? 0.25 : 0.55}
              />
            )),
          )}
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}
