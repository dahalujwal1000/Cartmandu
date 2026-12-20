import { useId, type ReactNode } from "react";
import type { FestivalTheme } from "./festivalCalendar";
import { useFestivalPaused } from "./festivalPause";

/**
 * The festival's decorations, hung under the header of every shopping page (DESIGN.md, Festival
 * themes): candy canes and baubles for Christmas, kites for Dashain, marigolds for Tihar, prayer
 * flags for Lhosar. They scroll away with the page, never take a tap, and sway only while
 * festival motion plays.
 *
 * Each tile is 160 by 32: a swag either side of the middle joint at (80, 2), where an ornament
 * hangs, in one of three variants. Every ornament ends above y = 31.
 */
const SWAG = "M0 2Q40 14 80 2Q120 14 160 2";

/** Points `t` of the way along both swags of a tile, with the strand's slope there in degrees. */
function points(ts: readonly number[]) {
  return [0, 80].flatMap((offset) =>
    ts.map((t) => ({
      x: offset + 80 * t,
      y: 2 + 24 * t * (1 - t),
      slope: (Math.atan2(24 * (1 - 2 * t), 80) * 180) / Math.PI,
    })),
  );
}

function star(cx: number, cy: number, r: number) {
  return Array.from({ length: 10 }, (_, k) => {
    const reach = k % 2 ? r * 0.45 : r;
    const angle = (k * Math.PI) / 5 - Math.PI / 2;
    return `${(cx + Math.cos(angle) * reach).toFixed(2)},${(cy + Math.sin(angle) * reach).toFixed(2)}`;
  }).join(" ");
}

function thread(to: number, color: string) {
  return <path d={`M80 2V${to}`} stroke={color} strokeWidth="0.8" />;
}

function rhododendron(cx: number, cy: number, r: number, color: string) {
  return (
    <>
      {[0, 1, 2, 3, 4].map((k) => {
        const angle = (k * 2 * Math.PI) / 5 - Math.PI / 2;
        return (
          <circle
            key={k}
            cx={cx + Math.cos(angle) * r * 0.9}
            cy={cy + Math.sin(angle) * r * 0.9}
            r={r * 0.75}
            fill={color}
          />
        );
      })}
      <circle cx={cx} cy={cy} r={r * 0.42} fill="#ffd166" />
    </>
  );
}

const CANE = "M83 26V7.5a3.5 3.5 0 0 0-7 0v2";
const LIGHTS = ["#ffd166", "#ef476f", "#7bdff2"];
const KITES = [
  ["#ffd166", "#e63946", -9],
  ["#f8f4ea", "#1d70b8", 7],
  ["#f4a261", "#2a9d8f", -3],
] as const;
const MARIGOLDS = [
  ["#ff9f1c", "#ffc93c"],
  ["#ffc93c", "#ffdd57"],
  ["#ff9f1c", "#ffbf3c"],
] as const;
const RHODODENDRONS = ["#d62839", "#f25c78", "#c9184a"];
const HOLI = ["#ff4fa3", "#ffd23f", "#3ee0cf", "#ff8a3d", "#a66bff", "#4ea8de"];
const LUNGTA = ["#2b6cb0", "#f7f3e8", "#d64541", "#2f9e5b", "#f2c12e"];

const TILES: Record<FestivalTheme, (variant: number, moon: string) => ReactNode> = {
  christmas: (variant) => (
    <>
      <path d={SWAG} fill="none" stroke="#1f5d34" strokeWidth="3.4" strokeLinecap="round" />
      <path d={SWAG} fill="none" stroke="#3f8f55" strokeWidth="1.4" strokeDasharray="1.5 2.5" />
      {points([0.2, 0.5, 0.8]).map(({ x, y }, k) => (
        <circle
          key={k}
          cx={x}
          cy={y + 2.4}
          r="1.6"
          fill={LIGHTS[k % 3]}
          stroke="#00000040"
          strokeWidth="0.4"
        />
      ))}
      <g className="fest-hang">
        {variant === 0 ? (
          <>
            <path d={CANE} fill="none" stroke="#7a1f2b" strokeWidth="4.4" strokeLinecap="round" />
            <path d={CANE} fill="none" stroke="#fbf7ef" strokeWidth="3" strokeLinecap="round" />
            <path d={CANE} fill="none" stroke="#d62f3a" strokeWidth="3" strokeDasharray="2.2 2.2" />
          </>
        ) : variant === 1 ? (
          <>
            {thread(13, "#a08a5c")}
            <rect x="78" y="12" width="4" height="2.6" rx="0.6" fill="#d4af37" />
            <circle cx="80" cy="20.5" r="6.2" fill="#d62f3a" stroke="#7a1f2b" strokeWidth="0.8" />
            <circle cx="77.8" cy="18.4" r="1.7" fill="#fff" opacity="0.6" />
          </>
        ) : (
          <>
            {thread(10, "#a08a5c")}
            <polygon
              points={star(80, 17.5, 6.6)}
              fill="#f2c14e"
              stroke="#8a6400"
              strokeWidth="0.7"
              strokeLinejoin="round"
            />
          </>
        )}
      </g>
    </>
  ),
  dashain: (variant) => {
    const [upper, lower, tilt] = KITES[variant]!;
    return (
      <>
        <path d={SWAG} fill="none" stroke="#a8916a" strokeWidth="0.9" />
        <g className="fest-hang">
          {thread(6, "#a8916a")}
          <g transform={`rotate(${tilt} 80 16)`}>
            <path d="M80 6 87.5 14.5 80 26 72.5 14.5Z" fill={lower} />
            <path d="M80 6 87.5 14.5H72.5Z" fill={upper} />
            <path
              d="M77.5 26h5L80 30Z"
              fill={upper}
              stroke="#3a2a1a"
              strokeOpacity="0.45"
              strokeWidth="0.5"
            />
            <path
              d="M80 6 87.5 14.5 80 26 72.5 14.5Z"
              fill="none"
              stroke="#3a2a1a"
              strokeOpacity="0.55"
              strokeWidth="0.8"
              strokeLinejoin="round"
            />
            <path
              d="M80 6V26M72.5 14.5H87.5"
              stroke="#3a2a1a"
              strokeOpacity="0.4"
              strokeWidth="0.6"
            />
          </g>
        </g>
      </>
    );
  },
  tihar: (variant) => (
    <>
      {points(Array.from({ length: 13 }, (_, k) => (k + 0.5) / 13)).map(({ x, y }, k) => (
        <circle
          key={k}
          cx={x}
          cy={y}
          r="2.5"
          fill={MARIGOLDS[0][k % 2]}
          stroke="#b35c00"
          strokeWidth="0.4"
        />
      ))}
      <g className="fest-hang">
        {variant === 1 ? (
          <>
            {thread(8, "#b35c00")}
            {/* An akash kandil, the star lantern hung for Tihar. */}
            <path
              d="M80 8 86 15.5 80 24 74 15.5Z"
              fill="#e85d75"
              stroke="#8f2140"
              strokeWidth="0.7"
              strokeLinejoin="round"
            />
            <path d="M80 11 83.4 15.5 80 20.6 76.6 15.5Z" fill="#ffd166" />
            <path
              d="M77.6 24l-1 5M80 24v6M82.4 24l1 5"
              stroke="#e85d75"
              strokeWidth="0.9"
              strokeLinecap="round"
            />
          </>
        ) : (
          <>
            {thread(5, "#b35c00")}
            {[7, 11.6, 16.2, 20.8].map((y, k) => (
              <circle
                key={k}
                cx="80"
                cy={y}
                r="2.6"
                fill={MARIGOLDS[variant]![k % 2]}
                stroke="#b35c00"
                strokeWidth="0.4"
              />
            ))}
            <ellipse cx="80" cy="26.4" rx="1.5" ry="3" fill="#4c8b2b" />
          </>
        )}
      </g>
    </>
  ),
  nepali_new_year: (variant) => (
    <>
      <path d={SWAG} fill="none" stroke="#3e7b39" strokeWidth="2.2" />
      {points([0.25, 0.75]).map(({ x, y }, k) => (
        <ellipse
          key={k}
          cx={x}
          cy={y + 1.6}
          rx="2.8"
          ry="1.2"
          fill="#4e9a43"
          transform={`rotate(${k % 2 ? -25 : 25} ${x} ${y + 1.6})`}
        />
      ))}
      {points([0.5]).map(({ x, y }, k) => (
        <g key={k}>{rhododendron(x, y + 1, 2.4, RHODODENDRONS[(variant + k) % 3]!)}</g>
      ))}
      <g className="fest-hang">
        {thread(11, "#3e7b39")}
        <ellipse
          cx="76.6"
          cy="11.5"
          rx="3"
          ry="1.3"
          fill="#4e9a43"
          transform="rotate(35 76.6 11.5)"
        />
        <ellipse
          cx="83.4"
          cy="11.5"
          rx="3"
          ry="1.3"
          fill="#4e9a43"
          transform="rotate(-35 83.4 11.5)"
        />
        {rhododendron(80, 17.5, 3.1, RHODODENDRONS[variant]!)}
        {rhododendron(80, 25, 2, RHODODENDRONS[(variant + 1) % 3]!)}
      </g>
    </>
  ),
  holi: (variant) => (
    <>
      <path d={SWAG} fill="none" stroke="#8d7b68" strokeWidth="0.9" />
      {points([0.22, 0.5, 0.78]).map(({ x, y, slope }, k) => (
        <path
          key={k}
          d={`M${x - 4.5} ${y}H${x + 4.5}L${x} ${y + 9}Z`}
          fill={HOLI[k % 6]}
          stroke="#00000030"
          strokeWidth="0.4"
          transform={`rotate(${slope.toFixed(1)} ${x} ${y})`}
        />
      ))}
      <g className="fest-hang">
        {thread(9, "#8d7b68")}
        {/* A tassel of coloured powder. */}
        <circle cx="80" cy="12.5" r="3.2" fill={HOLI[variant * 2]} />
        <circle cx="77.6" cy="18" r="2.7" fill={HOLI[variant * 2 + 1]} />
        <circle cx="82.4" cy="22.6" r="2.4" fill={HOLI[(variant * 2 + 2) % 6]} />
        <circle cx="79.4" cy="27" r="1.8" fill={HOLI[(variant * 2 + 3) % 6]} />
      </g>
    </>
  ),
  chhath: (variant) => (
    <>
      {/* A toran: mango leaves and marigolds on a rope. */}
      <path d={SWAG} fill="none" stroke="#8d6e3f" strokeWidth="1.2" />
      {points([0.12, 0.31, 0.5, 0.69, 0.88]).map(({ x, y }, k) => (
        <path
          key={k}
          d={`M${x} ${y}q2.6 4.2 0 8.4q-2.6-4.2 0-8.4Z`}
          fill="#4f8f3a"
          stroke="#2f5f22"
          strokeWidth="0.5"
        />
      ))}
      {points([0.215, 0.405, 0.595, 0.785]).map(({ x, y }, k) => (
        <circle
          key={k}
          cx={x}
          cy={y + 1}
          r="1.9"
          fill="#ffbf3c"
          stroke="#b35c00"
          strokeWidth="0.4"
        />
      ))}
      <g className="fest-hang">
        {thread(5, "#8d6e3f")}
        {[7, 11.4, 15.8].map((y, k) => (
          <circle
            key={k}
            cx="80"
            cy={y}
            r="2.4"
            fill={MARIGOLDS[(variant + 1) % 3]![k % 2]}
            stroke="#b35c00"
            strokeWidth="0.4"
          />
        ))}
        {/* The rising sun Chhath is offered to. */}
        <circle cx="80" cy="23.2" r="3.6" fill="#ffb347" stroke="#c2410c" strokeWidth="0.7" />
        <path
          d="M80 28.2v1.2M75 23.2h-1.2M85 23.2h1.2M76.5 26.7l-.9.9M83.5 26.7l.9.9"
          stroke="#c2410c"
          strokeWidth="0.8"
          strokeLinecap="round"
        />
      </g>
    </>
  ),
  losar: () => (
    <>
      {/* Prayer flags (lungta) in their order: blue, white, red, green, yellow. */}
      <path d="M0 2Q80 18 160 2" fill="none" stroke="#6b5d4f" strokeWidth="0.8" />
      {Array.from({ length: 10 }, (_, k) => {
        const x = 8 + 16 * k;
        const t = x / 160;
        const y = 2 + 32 * t * (1 - t);
        const slope = (Math.atan2(32 * (1 - 2 * t), 160) * 180) / Math.PI;
        return (
          <g key={k} transform={`rotate(${slope.toFixed(1)} ${x} ${y})`}>
            <rect
              className="fest-flutter"
              x={x - 6}
              y={y - 0.4}
              width="12"
              height="13"
              fill={LUNGTA[k % 5]}
              stroke="#00000030"
              strokeWidth="0.5"
            />
          </g>
        );
      })}
    </>
  ),
  eid: (variant, moon) => (
    <>
      <path d={SWAG} fill="none" stroke="#c9a227" strokeWidth="1" strokeDasharray="2.2 1.6" />
      {points([0.5]).map(({ x, y }, k) => (
        <g key={k}>
          <path d={`M${x} ${y}v3`} stroke="#c9a227" strokeWidth="0.7" />
          <polygon
            points={star(x, y + 5.2, 2.4)}
            fill="#f2d37a"
            stroke="#8a6400"
            strokeWidth="0.5"
          />
        </g>
      ))}
      <g className="fest-hang">
        {variant === 0 ? (
          <>
            {/* A fanous lantern. */}
            {thread(7.5, "#c9a227")}
            <path d="M80 7.5 84 11H76Z" fill="#b8860b" />
            <rect
              x="75.8"
              y="11"
              width="8.4"
              height="10.5"
              rx="1.8"
              fill="#e3b23c"
              stroke="#8a6400"
              strokeWidth="0.7"
            />
            <rect x="78" y="13" width="4" height="6.5" rx="0.9" fill="#fff2c4" />
            <path d="M76.5 21.5h7l-1.8 2.6h-3.4Z" fill="#b8860b" />
            <path d="M80 24.1v4.4" stroke="#b8860b" strokeWidth="1" strokeLinecap="round" />
          </>
        ) : variant === 1 ? (
          <>
            {thread(11.4, "#c9a227")}
            <circle
              cx="80"
              cy="18"
              r="6.6"
              fill="#d39b1c"
              stroke="#8a6400"
              strokeWidth="0.7"
              mask={`url(#${moon})`}
            />
          </>
        ) : (
          <>
            {thread(9, "#c9a227")}
            <polygon
              points={star(80, 16, 6)}
              fill="#f2d37a"
              stroke="#8a6400"
              strokeWidth="0.7"
              strokeLinejoin="round"
            />
          </>
        )}
      </g>
    </>
  ),
  new_year: (variant) => (
    <>
      <path d={SWAG} fill="none" stroke="#e0b440" strokeWidth="2.6" strokeLinecap="round" />
      <path d={SWAG} fill="none" stroke="#fff4c8" strokeWidth="1" strokeDasharray="0.8 2.4" />
      <g className="fest-hang">
        {variant === 0 ? (
          <>
            {thread(9.5, "#b0b6c2")}
            <polygon
              points={star(80, 16.5, 6.4)}
              fill="#f4c542"
              stroke="#8a6400"
              strokeWidth="0.7"
              strokeLinejoin="round"
            />
          </>
        ) : variant === 1 ? (
          <>
            {thread(14, "#b0b6c2")}
            <polygon
              points={star(80, 20, 5.2)}
              fill="#dfe3ea"
              stroke="#6b7280"
              strokeWidth="0.7"
              strokeLinejoin="round"
            />
          </>
        ) : (
          <>
            <path
              d="M80 2c-4 4 4 7 0 11s4 7 0 11"
              fill="none"
              stroke="#ff6fae"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
            <path
              d="M81 3c3 4-3 7 0 11s-3 7 0 10"
              fill="none"
              stroke="#4ea8de"
              strokeWidth="1.4"
              strokeLinecap="round"
            />
          </>
        )}
      </g>
    </>
  ),
};

/** Enough tiles for a wide screen; the row is centred and clips the rest. */
const TILE_COUNT = 16;

/** `children` sit at the row's right end, outside the decoration: the page's pause control. */
export function FestivalGarland({
  theme,
  children,
}: {
  theme: FestivalTheme;
  children?: ReactNode;
}) {
  const paused = useFestivalPaused();
  const moon = "festival-moon" + useId().replace(/[^\w-]/g, "");
  const tile = TILES[theme];
  return (
    <div className="festival-garland-anchor print:hidden">
      <div
        aria-hidden="true"
        className="festival-garland"
        data-festival={theme}
        data-paused={paused || undefined}
      >
        {theme === "eid" && (
          <svg width="0" height="0" className="absolute">
            {/* The crescent: a disc less a smaller one set off to its upper right. */}
            <mask id={moon} maskUnits="userSpaceOnUse" x="0" y="0" width="160" height="32">
              <rect width="160" height="32" fill="#fff" />
              <circle cx="83.2" cy="16.2" r="5.5" fill="#000" />
            </mask>
          </svg>
        )}
        {Array.from({ length: TILE_COUNT }, (_, i) => (
          <svg key={i} className="festival-garland-tile" viewBox="0 0 160 32" focusable="false">
            {tile(i % 3, moon)}
          </svg>
        ))}
      </div>
      {children}
    </div>
  );
}
