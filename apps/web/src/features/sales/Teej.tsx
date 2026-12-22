import { Flower, Lamp, points, SWAG, Temple, thread } from "./festivalParts";

/** Teej: green and red glass beads (pote), the gold tilhari, bangles and the lamp of the fast. */

const RED = ["#f0364f", "#c4122f"];
const GREEN = ["#2fae66", "#157a43"];

/** Points along one hanging strand, `sag` deep, from (`left`, -8) to (`right`, -8). */
function strand(left: number, right: number, sag: number, gap: number) {
  const count = Math.round((right - left + sag) / gap);
  return Array.from({ length: count }, (_, i) => {
    const t = i / (count - 1);
    return { x: left + (right - left) * t, y: -8 + 4 * sag * t * (1 - t) };
  });
}

/** Strands of glass beads (pote) with the gold tilhari in the middle, as married women wear. */
function Pote() {
  return (
    <>
      {[0, 1, 2, 3, 4].map((n) => (
        <g key={n}>
          {strand(182 + n * 9, 426 - n * 9, 112 - n * 7, 6.4).map(({ x, y }, i) => (
            <circle
              key={i}
              cx={x}
              cy={y}
              r="3.1"
              fill={(n % 2 ? GREEN : RED)[i % 2]}
              stroke="#5a0b2e"
              strokeWidth=".5"
            />
          ))}
        </g>
      ))}
      <g transform="translate(304 90)">
        <rect x="-31" y="-20" width="62" height="38" rx="9" fill="#c9851d" />
        <rect x="-31" y="-20" width="62" height="29" rx="9" fill="#ffcf56" />
        <path
          stroke="#a8650f"
          strokeWidth="2.4"
          d="M-20-20V18M-10-20V18M0-20V18M10-20V18M20-20V18"
          opacity=".75"
        />
        <rect x="-36" y="-22" width="8" height="42" rx="4" fill="#ffe08a" />
        <rect x="28" y="-22" width="8" height="42" rx="4" fill="#ffe08a" />
        <path fill="#fff6cf" d="M-26-15H26V-11H-26Z" opacity=".8" />
      </g>
    </>
  );
}

/** Glass bangles, stacked. */
function Bangles({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`} fill="none">
      {[RED[0], "#ffcf56", GREEN[0], RED[0], "#ffcf56", GREEN[0]].map((color, i) => (
        <g key={i}>
          <ellipse cy={-i * 6} rx="34" ry="11" stroke="#4c0a2a" strokeWidth="6.4" />
          <ellipse cy={-i * 6} rx="34" ry="11" stroke={color} strokeWidth="4.6" />
        </g>
      ))}
    </g>
  );
}

export function Teej() {
  return (
    <>
      <circle cx="304" cy="120" r="112" fill="#ff9a5c" opacity=".12" />
      <circle cx="304" cy="120" r="78" fill="#ffc67a" opacity=".16" />
      <path fill="#5f0c3c" d="M0 200Q150 138 262 172T460 142V200Z" />
      <Temple x={438} y={188} scale={0.82} />
      <Temple x={182} y={190} scale={0.4} />
      <Pote />
      <ellipse cx="312" cy="190" rx="142" ry="13" fill="#3f0728" />
      <ellipse cx="312" cy="186" rx="138" ry="11" fill="#d98f2b" />
      <ellipse cx="312" cy="184" rx="126" ry="8" fill="#ffd27a" />
      <Lamp x={300} y={158} s={0.5} />
      <Bangles x={394} y={180} />
      <Flower x={218} y={180} color="#ff5f7e" s={0.95} />
      <Flower x={243} y={186} color="#ffb21f" s={0.8} />
      <Flower x={350} y={188} color="#ff5f7e" s={0.72} />
    </>
  );
}

const HANGING = 12;

/** One tile of the garland under the header: beads, then a tilhari, bangles or a red flower. */
export function teejTile(variant: number) {
  return (
    <>
      <path d={SWAG} fill="none" stroke="#7a1238" strokeWidth="1" />
      {points(Array.from({ length: HANGING }, (_, k) => (k + 0.5) / HANGING)).map(({ x, y }, k) => (
        <circle
          key={k}
          cx={x}
          cy={y}
          r="2.2"
          fill={k % 4 === 3 ? "#ffcf56" : (k % 2 ? GREEN : RED)[0]}
          stroke="#5a0b2e"
          strokeWidth="0.5"
        />
      ))}
      <g className="fest-hang">
        {thread(9, "#7a1238")}
        {variant === 0 ? (
          <>
            <rect
              x="76.4"
              y="8"
              width="7.2"
              height="13"
              rx="1.8"
              fill="#f2bd3f"
              stroke="#8a5a06"
              strokeWidth="0.6"
            />
            <path
              d="M76.4 11.2h7.2M76.4 14.5h7.2M76.4 17.8h7.2"
              stroke="#8a5a06"
              strokeWidth="0.7"
            />
            <path
              d="M78 21.4l-1 7M80 21.4v8M82 21.4l1 7"
              stroke="#d81f3f"
              strokeWidth="1.3"
              strokeLinecap="round"
            />
          </>
        ) : variant === 1 ? (
          <g fill="none" strokeWidth="1.9">
            <circle cx="80" cy="16" r="7" stroke="#5a0b2e" strokeWidth="2.9" />
            <circle cx="80" cy="16" r="7" stroke={RED[0]} />
            <circle cx="80" cy="21.5" r="6.6" stroke="#0c4a29" strokeWidth="2.9" />
            <circle cx="80" cy="21.5" r="6.6" stroke={GREEN[0]} />
          </g>
        ) : (
          <>
            {[0, 72, 144, 216, 288].map((turn) => (
              <ellipse
                key={turn}
                cx="80"
                cy="13.2"
                rx="3"
                ry="4.6"
                fill="#e8294b"
                stroke="#8f1030"
                strokeWidth="0.5"
                transform={`rotate(${turn} 80 17.6)`}
              />
            ))}
            <circle cx="80" cy="17.6" r="2.1" fill="#ffcf56" />
          </>
        )}
      </g>
    </>
  );
}
