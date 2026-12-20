import type { SaleEventOut } from "../../api/client";
import "./festival.css";

export type Theme = SaleEventOut["theme"];
/** Each theme's ground. Every one keeps white text at 7:1 or more and is told apart from every
 * other by colour alone (CIEDE2000 of 9 or more): see tests/festival.test.ts. */
export const themes = {
  classic: "#24244f",
  dashain: "#811e33",
  tihar: "#441754",
  nepali_new_year: "#14475c",
  holi: "#562186",
  chhath: "#83360f", // dusk orange, apart from Dashain's red
  losar: "#123e72",
  eid: "#00534e",
  christmas: "#14532d", // pine green, apart from Eid's teal
  new_year: "#080b24", // night sky, apart from Cartmandu's navy
} satisfies Record<Theme, string>;

function Stars() {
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

function Peaks() {
  return (
    <>
      <path
        fill="#7794bd"
        d="M0 195L102 125 133 135 219 48 257 86 279 72 320 114 397 59 460 113V200H0Z"
      />
      <path
        fill="#ffefdc"
        d="M127 144L219 48 257 86 279 72 308 104 279 88 272 97 250 95 232 69 241 103 212 81 197 112 193 96Z M311 123L397 59 443 98 407 81 420 105 388 83 370 104 370 94Z"
      />
      <path
        fill="#39577f"
        d="M14 200L125 137 146 155 193 112 246 156 307 105 339 128 423 97 460 114V200Z"
      />
      <path fill="#183955" d="M0 200Q114 154 161 174Q262 115 355 155L460 119V200Z" />
    </>
  );
}

function Temple({ x, y, scale = 1 }: { x: number; y: number; scale?: number }) {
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

function Kite({
  x,
  y,
  s,
  angle,
  color,
}: {
  x: number;
  y: number;
  s: number;
  angle: number;
  color: string;
}) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${angle}) scale(${s})`}>
      <g className="fest-kite" style={{ animationDelay: `-${x / 40}s` }}>
        <path d="M0 30Q-3 69-64 77T-182 159" fill="none" stroke="#ffdb95" strokeWidth="1.4" />
        <path fill={color} d="M0-38L38 0 0 38-38 0Z" />
        <path fill="#fff2c9" d="M0-38V0H-38ZM0 0H38L0 38Z" />
        <path stroke="#873044" strokeWidth="1.4" fill="none" d="M0-38V38M-38 0Q0-32 38 0" />
        <path fill={color} d="M0 37l10 13h-20zM-13 60l-11-4 6 14 5-10 11 4-6-14Z" />
      </g>
    </g>
  );
}

function Dashain() {
  return (
    <>
      <circle cx="327" cy="115" r="65" fill="#ffb052" />
      <circle cx="327" cy="115" r="52" fill="#ffe593" />
      <path d="M0 200Q160 97 253 150T460 110V200Z" fill="#b94544" />
      <path d="M36 200Q123 152 225 179T460 144V200Z" fill="#621c37" />
      <Temple x={373} y={197} scale={0.85} />
      <Temple x={444} y={201} scale={0.55} />
      <Kite x={194} y={67} s={1.02} angle={-16} color="#f36232" />
      <Kite x={302} y={39} s={0.57} angle={14} color="#10a9a1" />
      <Kite x={112} y={122} s={0.43} angle={-26} color="#f3ab19" />
    </>
  );
}

function Lamp({ x, y, s }: { x: number; y: number; s: number }) {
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

function Flower({ x, y, color, s = 1 }: { x: number; y: number; color: string; s?: number }) {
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

function Tihar() {
  return (
    <>
      <Stars />
      {Array.from({ length: 27 }, (_, i) => (
        <Flower
          key={i}
          x={40 + i * 17}
          y={-5 + Math.sin(i * 0.36) * 22}
          s={0.77}
          color={i % 4 < 2 ? "#ffb621" : "#ff6b28"}
        />
      ))}
      <ellipse cx="284" cy="177" rx="152" ry="14" fill="#ff8e4b" opacity=".14" />
      <Lamp x={169} y={137} s={0.64} />
      <Lamp x={400} y={137} s={0.64} />
      <Lamp x={284} y={126} s={1.13} />
      {[120, 212, 236, 334, 352, 449].map((x, i) => (
        <Flower
          key={i}
          x={x}
          y={178 + (i % 2) * 8}
          color={i % 2 ? "#ff6242" : "#ff9e23"}
          s={0.64}
        />
      ))}
    </>
  );
}

function Burst({ x, y, r, color }: { x: number; y: number; r: number; color: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${r / 70})`} strokeLinecap="round">
      <g className="fest-burst" style={{ animationDelay: `-${x / 92}s` }}>
        {Array.from({ length: 30 }, (_, i) => (
          <g key={i} transform={`rotate(${i * 12})`}>
            <path d={i % 2 ? "M0 12v26" : "M0 22v32"} stroke={color} strokeWidth="2.3" />
            <circle cy={i % 2 ? 48 : 66} r="2.3" fill="#fff1a9" />
          </g>
        ))}
      </g>
    </g>
  );
}

function Pine({ x, y, s, lights = false }: { x: number; y: number; s: number; lights?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path stroke="#723f32" strokeWidth="10" d="M0 0V-30" />
      {[0, 1, 2].map((i) => (
        <g key={i} transform={`translate(0 ${-86 - i * 33}) scale(${1 - i * 0.21} 1)`}>
          <path fill={lights ? "#15785d" : "#163f42"} d="M0 0L57 76Q0 89-57 76Z" />
          <path fill={lights ? "#39ac84" : "#b6dedb"} d="M0 0L31 42 4 30-18 46-14 34-40 55Z" />
          {lights && (
            <>
              <path d="M-46 62Q-3 92 42 56" stroke="#ffd473" strokeWidth="3" fill="none" />
              <circle cx="-23" cy="59" r="6" fill="#fa4d46" />
              <circle cx="24" cy="50" r="5" fill="#ffe699" />
              <g className="fest-lights" style={{ animationDelay: `-${i * 0.53}s` }}>
                <circle cx="24" cy="50" r="12" fill="#fff79e" opacity=".34" />
                <circle cx="-23" cy="59" r="10" fill="#ff946d" opacity=".5" />
                <circle cx="-23" cy="59" r="3" fill="#fff2c8" />
                <circle cx="0" cy="74" r="4" fill="#fffab4" />
              </g>
            </>
          )}
        </g>
      ))}
      {lights && <path fill="#ffde75" d="M0-170l5 12 13 1-10 9 3 13-11-7-11 7 3-13-10-9 13-1z" />}
    </g>
  );
}

function Christmas() {
  return (
    <>
      <Stars />
      <circle cx="220" cy="64" r="58" fill="#ffe8ae" opacity=".09" />
      <circle cx="220" cy="64" r="45" fill="#fff1bf" opacity=".14" />
      <circle cx="220" cy="64" r="36" fill="#fff0bf" />
      <path fill="#86bdb3" d="M0 200L148 114 187 125 235 84 308 138 415 83 460 129V200Z" />
      <Pine x={132} y={179} s={0.49} />
      <Pine x={166} y={180} s={0.69} />
      <Pine x={432} y={180} s={0.86} />
      <path fill="#f6fbeb" d="M0 200Q122 151 266 170T460 146V200Z" />
      <path fill="#ac4539" d="M164 170V132H229L258 106L286 132V170Z" />
      <path d="M201 116V88H216V116" fill="#933740" />
      <path d="M198 87H219" stroke="#fff8eb" strokeWidth="5" />
      {[0, 1, 2].map((i) => (
        <circle
          key={i}
          className="fest-smoke"
          style={{ animationDelay: `-${i * 1.7}s` }}
          cx="209"
          cy="82"
          r="4"
          fill="#fff"
          opacity="0"
        />
      ))}
      <path fill="#542e3a" d="M150 137L187 100H259L229 137Z" />
      <path
        fill="none"
        strokeWidth="8"
        stroke="#fff8e8"
        d="M151 136L186 100H258L293 136M224 136L258 100"
      />
      <path stroke="#ffc960" strokeWidth="12" d="M183 145v14m23-14v14m52-28v13m0 7v18" />
      <Pine x={352} y={190} s={1.03} lights />
      <path fill="#d43639" d="M288 158H326V190H288ZM383 165H425V190H383Z" />
      <path stroke="#ffce69" strokeWidth="5" d="M307 158v32m-19-22h38m78-3v25m-21-17h42" />
    </>
  );
}

function Spring() {
  return (
    <>
      <g className="fest-sun">
        <circle cx="305" cy="89" r="83" fill="#ffbe8e" opacity=".18" />
        <circle cx="305" cy="89" r="69" fill="#ff9968" />
        <circle cx="305" cy="89" r="52" fill="#ffe8a1" />
      </g>
      <Peaks />
      <Temple x={320} y={201} scale={0.79} />
      <path d="M460 67Q435 113 373 170L355 200H460Z" fill="#092d38" />
      {Array.from({ length: 15 }, (_, i) => (
        <Flower
          key={i}
          x={450 - i * 8}
          y={107 + ((i * 37) % 51) + i * 4}
          color={i % 2 ? "#fb5970" : "#ce2144"}
          s={0.78 + (i % 4) * 0.15}
        />
      ))}
    </>
  );
}

function Losar() {
  return (
    <>
      <Peaks />
      <path fill="#fcf2d7" d="M208 198a77 76 0 0 1 154 0Z" />
      <path fill="#e3a44d" d="M262 128V88H308V128L285 122Z" />
      <path fill="#ffdc75" d="M258 89L285 14 312 89Z" />
      <path
        stroke="#ae6532"
        strokeWidth="3"
        d="M262 82h46M265 74h40M268 66h34M271 58h28M274 50h22M277 42h16"
      />
      <circle cx="285" cy="17" r="5" fill="#ffcf58" />
      <path
        stroke="#1a3056"
        fill="white"
        strokeWidth="1.6"
        d="M265 103Q273 95 282 103Q273 109 265 103ZM288 103Q297 95 305 103Q297 109 288 103Z"
      />
      <circle cx="274" cy="102" r="3" />
      <circle cx="296" cy="102" r="3" />
      <path stroke="#1a3056" fill="none" strokeWidth="2" d="M281 111q6-5 7 0l-4 6" />
      <path fill="#ffa53f" d="M211 185Q285 130 359 185Q285 148 211 185Z" />
      {[-1, 1].map((dir) => (
        <g key={dir} transform={`translate(285 19) scale(${dir} 1)`}>
          <path d="M0 0L250 143" stroke="#ffdb84" />
          {Array.from({ length: 14 }, (_, i) => (
            <g key={i} transform={`translate(${i * 17 + 7} ${i * 9.7 + 4})`}>
              <path
                fill={["#2e83dd", "#fff1dc", "#fc5241", "#12aa78", "#ffd84b"][i % 5]}
                className="fest-flag"
                style={{ animationDelay: `-${i * 0.11}s` }}
                d="M0 0l14 8-3 19-14-7Z"
              />
            </g>
          ))}
        </g>
      ))}
    </>
  );
}

function Chhath() {
  return (
    <>
      <g className="fest-sun">
        <circle cx="240" cy="102" r="90" fill="#ffbd41" opacity=".22" />
        <circle cx="240" cy="102" r="63" fill="#ff973f" />
        <circle cx="240" cy="102" r="50" fill="#ffea93" />
      </g>
      {/* Tuned to the dusk-orange ground: brown far bank, sunlit water. */}
      <path fill="#43190b" d="M0 99Q90 68 174 116H310L460 84V134H0Z" />
      <path fill="#b04a1e" d="M0 120H460V200H0Z" />
      {[57, 40, 50, 22, 37, 22, 12, 21, 7].map((w, i) => (
        <rect
          className="fest-water"
          style={{ animationDelay: `-${i * 0.51}s` }}
          key={i}
          x={240 - w}
          width={2 * w}
          height="4"
          rx="2"
          y={122 + 9 * i}
          fill="#ffc767"
        />
      ))}
      {[0, 1, 2].map((i) => (
        <g key={i} transform={`translate(${371 + i * 27} 155) rotate(${i * 13 - 11})`}>
          <path stroke="#8fc270" strokeWidth="6" d="M0 0v-100" />
          <path stroke="#467250" strokeWidth="7" strokeDasharray="2 16" d="M0 0v-92" />
          <path
            fill="#7faf4d"
            d="M0-80Q-6-121-49-125Q-13-112 0-80M0-80Q20-133 48-123Q13-112 0-80M0-80Q-16-120 7-148Z"
          />
        </g>
      ))}
      <ellipse cx="363" cy="179" rx="79" ry="8" fill="#6c290c" />
      <ellipse cx="350" cy="123" rx="21" ry="36" transform="rotate(-29 350 123)" fill="#a9522e" />
      <circle cx="383" cy="132" r="22" fill="#f76c1e" />
      <path fill="#ffc940" d="M312 108Q327 143 378 119Q343 179 312 108Z" />
      <path fill="#de8b37" d="M292 134H433Q423 182 363 182Q303 182 292 134Z" />
      <path fill="none" stroke="#ffcb69" strokeWidth="5" d="M289 134H436M300 148H425M312 163H414" />
      <path
        stroke="#a35227"
        strokeWidth="3"
        d="M323 138l14 36m4-36 8 39m14-39v39m21-39-8 39m27-39-15 36"
      />
      <Lamp x={135} y={145} s={0.45} />
    </>
  );
}

function Holi() {
  return (
    <>
      {["#ff477e", "#ffb905", "#20cbca"].map((color, i) => (
        <g
          key={color}
          transform={`translate(${165 + 115 * i} ${i === 1 ? 78 : 107}) rotate(${i * 55})`}
          fill={color}
        >
          <g className="fest-powder" style={{ animationDelay: `-${i * 1.3}s` }}>
            {Array.from({ length: 21 }, (_, j) => (
              <g key={j} transform={`rotate(${j * 137})`}>
                <ellipse cy={-30 - (j % 5) * 4} ry={12 + (j % 4) * 5} rx={5 + (j % 3) * 4} />
                <circle cy={-68 - (j % 6) * 5} r={1 + (j % 4)} />
              </g>
            ))}
            <circle r="49" />
          </g>
        </g>
      ))}
      {["#db0c64", "#ff7900", "#008dae"].map((color, i) => (
        <g key={color} transform={`translate(${156 + i * 115} ${i === 1 ? 147 : 139})`}>
          <path fill={color} d="M-55 0Q-36-10-5-42Q0-47 6-41L55 0Z" />
          <path fill="#fff" opacity=".35" d="M-55 0L-2-45-17-13Z" />
          <path fill="#fff1d0" d="M-60 0H60Q49 39 0 39Q-49 39-60 0" />
          <path stroke="#cf7745" strokeWidth="5" d="M-56 9H56M-47 20H47" />
        </g>
      ))}
    </>
  );
}

function Eid() {
  return (
    <>
      <Stars />
      <path fill="#ffe59c" d="M286 20A73 73 0 1 0 360 137A67 67 0 0 1 286 20Z" />
      <path fill="#ffe59c" d="M326 52l6 16h17l-14 10 5 17-14-11-14 11 5-17-14-10h17Z" />
      {[151, 390, 441].map((x, i) => (
        <g
          key={x}
          transform={`translate(${x} ${[45, 16, 60][i]})`}
          stroke="#ffd16d"
          strokeWidth="2"
        >
          <g className="fest-lantern" style={{ animationDelay: `-${i * 1.3}s` }}>
            <path d="M0-60V0M-19 25L0 0 19 25Z" fill="#327763" />
            <path fill="#ffb340" d="M-17 25H17V68L0 82-17 68Z" />
            <path fill="#fff6b5" d="M-9 68V37L0 27 9 37V68Z" />
            <path d="M-21 25H21M-21 68H21M0 82V96" />
          </g>
        </g>
      ))}
      <path
        d="M0 200Q81 146 190 190H230V165Q212 150 264 125Q316 150 298 165V190H356Q392 149 460 181V200Z"
        fill="#003331"
      />
    </>
  );
}

function NewYear() {
  return (
    <>
      <Stars />
      <Burst x={174} y={79} r={54} color="#f9ab79" />
      <Burst x={306} y={76} r={74} color="#ffe18c" />
      <Burst x={416} y={91} r={39} color="#87dcff" />
      <path fill="#0b1239" d="M0 200L88 179 164 185 250 170 334 190 460 157V200Z" />
      <Temple x={207} y={204} scale={0.57} />
      <Temple x={383} y={198} scale={0.72} />
      <Temple x={76} y={201} scale={0.33} />
    </>
  );
}

const scenes = {
  dashain: Dashain,
  tihar: Tihar,
  nepali_new_year: Spring,
  holi: Holi,
  chhath: Chhath,
  losar: Losar,
  eid: Eid,
  christmas: Christmas,
  new_year: NewYear,
};
export function FestivalArt({ theme }: { theme: Theme }) {
  if (!theme || theme === "classic") return null;
  const Scene = scenes[theme];
  if (!Scene) return null;
  return (
    <svg
      className="festival-art"
      aria-hidden="true"
      viewBox="0 0 460 200"
      preserveAspectRatio="xMaxYMax meet"
    >
      <Scene />
    </svg>
  );
}
