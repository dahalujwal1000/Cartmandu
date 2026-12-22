/** What more than one festival is drawn with: the pictures (FestivalArt.tsx) and the decorations
 * under the header (FestivalGarland.tsx). */

export function Stars() {
  return (
    <g className="fest-stars" fill="#fff5ca">
      {Array.from({ length: 31 }, (_, i) => (
        <circle
          key={i}
          cx={45 + ((i * 131) % 410)}
          cy={9 + ((i * i * 31) % 128)}
          r={i % 4 === 0 ? 1.9 : 0.95}
        />
      ))}
      <path d="M107 65l2 7 7 2-7 2-2 7-2-7-7-2 7-2zM398 26l2 9 8 2-8 2-2 9-2-9-8-2 8-2zM211 15l1 5 5 1-5 1-1 5-1-5-5-1 5-1z" />
    </g>
  );
}

export function Temple({ x, y, scale = 1 }: { x: number; y: number; scale?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <path fill="#241d39" d="M-55 0v-6h9v-6h8v-40h10v-29h9v-26h38v26h9v29h10v40h8v6h9v6z" />
      <path stroke="#ffcf76" strokeWidth="3" d="M0-109v-23" />
      <circle cy="-120" r="4" fill="#ffcf76" />
      {[0, 1, 2].map((i) => (
        <g key={i} transform={`translate(0 ${-112 + 29 * i}) scale(${0.64 + i * 0.2} 1)`}>
          <path
            fill="#301e36"
            stroke="#ed9458"
            strokeWidth="2"
            d="M-56 5Q-18 1 0-11Q18 1 56 5Q41 15 0 13Q-41 15-56 5Z"
          />
          <path stroke="#ffc067" strokeWidth="5" d="M-21 16v10m14-10v10M7 16v10m14-10v10" />
        </g>
      ))}
    </g>
  );
}

export function Lamp({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <g className="fest-flame" style={{ animationDelay: `-${x / 100}s` }}>
        {[58, 45, 32].map((r) => (
          <circle key={r} cy="-31" r={r} fill="#ffb126" opacity=".11" />
        ))}
        <path fill="#ffa31e" d="M0-1C-36-14 4-46 0-76C9-54 39-15 0-1Z" />
        <path fill="#fff2a4" d="M0-1C-22-13 3-33 3-48C13-30 21-10 0-1Z" />
      </g>
      <path fill="#ed6334" d="M-66-3Q-42 54 0 49Q42 54 66-3Q0 18-66-3Z" />
      <path fill="#a72d42" d="M-54 12Q0 36 54 12Q0 90-54 12" />
      <ellipse cy="-1" rx="66" ry="8" fill="#ffcf5e" />
      <ellipse cy="-2" rx="51" ry="4" fill="#fff4ad" />
      <path
        d="M-45 14Q0 41 45 14"
        stroke="#ffc14c"
        strokeWidth="5"
        strokeDasharray="3 5"
        fill="none"
      />
      <path fill="#ffba39" d="M-19 47H19L26 54H-26Z" />
    </g>
  );
}

export function Flower({
  x,
  y,
  color,
  s = 1,
}: {
  x: number;
  y: number;
  color: string;
  s?: number;
}) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} fill={color}>
      {Array.from({ length: 10 }, (_, i) => (
        <ellipse key={i} rx="5" ry="9" cy="-7" transform={`rotate(${36 * i})`} />
      ))}
      <circle r="6" fill="#ffbc29" />
      <circle r="3" fill="#a9432e" />
    </g>
  );
}

/** Both swags of a garland tile, 160 wide, meeting at the middle joint. */
export const SWAG = "M0 2Q40 14 80 2Q120 14 160 2";

/** Points `t` of the way along both swags of a tile, with the strand's slope there in degrees. */
export function points(ts: readonly number[]) {
  return [0, 80].flatMap((offset) =>
    ts.map((t) => ({
      x: offset + 80 * t,
      y: 2 + 24 * t * (1 - t),
      slope: (Math.atan2(24 * (1 - 2 * t), 80) * 180) / Math.PI,
    })),
  );
}

/** From the middle joint down to an ornament. */
export function thread(to: number, color: string) {
  return <path d={`M80 2V${to}`} stroke={color} strokeWidth="0.8" />;
}
