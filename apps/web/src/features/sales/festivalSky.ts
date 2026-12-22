import type { Theme } from "./FestivalArt";

/**
 * The light layer of festival motion over a whole shopping page (DESIGN.md, Festival themes):
 * kites for Dashain, snow for Christmas, petals, powder, stars, flags or confetti for the rest.
 * Few things at once, each with an edge that shows on the cream page as well as on navy.
 * Positions are functions of time, so a resize or a pause never makes anything jump.
 */
const tau = Math.PI * 2;
const frac = (x: number) => x - Math.floor(x);
const seed = (i: number) => frac(Math.sin(i * 127.1 + 311.7) * 43758.5453);

/** Square pixels of screen per thing in the air, at least `min` (phones), at most `max`. */
const DENSITY: Record<
  Exclude<Theme, "classic" | "dashain">,
  [per: number, min: number, max: number]
> = {
  christmas: [26_000, 16, 48],
  losar: [50_000, 10, 26],
  teej: [52_000, 8, 24],
  tihar: [52_000, 8, 24],
  nepali_new_year: [52_000, 8, 24],
  chhath: [52_000, 8, 24],
  holi: [90_000, 5, 14],
  eid: [70_000, 6, 18],
  new_year: [40_000, 10, 32],
};

/** How many things fly at once on a screen this size: a few kites, a light snowfall. */
export function skyCount(theme: Theme, w: number, h: number): number {
  if (theme === "classic") return 0;
  if (theme === "dashain") return w < 640 ? 2 : 3;
  const [per, min, max] = DENSITY[theme];
  return Math.round(Math.min(max, Math.max(min, (w * h) / per)));
}

type Ctx = CanvasRenderingContext2D;

function dot(ctx: Ctx, x: number, y: number, r: number, color: string | CanvasGradient) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, tau);
  ctx.fill();
}

/** From just above the top edge to just below the bottom one, then round again. */
function falling(v: number, time: number, speed: number, h: number, pad: number) {
  return frac(v + (time * speed) / (h + 2 * pad)) * (h + 2 * pad) - pad;
}

/** Each thing's own repeatable randomness: where, how deep, which phase. */
function traits(i: number) {
  return { u: seed(5 * i), v: seed(5 * i + 1), d: seed(5 * i + 2), a: tau * seed(5 * i + 3) };
}

// Paper kites (changa) in the colours of Dashain's rooftops: [upper half, lower half].
const KITES = [
  ["#ffd166", "#e63946"],
  ["#f8f4ea", "#1d70b8"],
  ["#f4a261", "#2a9d8f"],
  ["#fff1c1", "#d0378a"],
] as const;

function kite(ctx: Ctx, s: number, colors: readonly [string, string], t: number, dir: number) {
  const [upper, lower] = colors;
  // The string trails back towards a rooftop out of view.
  ctx.globalAlpha = 0.35;
  ctx.strokeStyle = "#5b4a3a";
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(0, s * 0.05);
  ctx.quadraticCurveTo(-dir * s * 0.9, s * 1.4, -dir * s * (1.7 + Math.sin(t) * 0.1), s * 2.8);
  ctx.stroke();
  // Partly see-through, so a kite passing over a word or a price never hides it.
  ctx.globalAlpha = 0.8;
  // A ribbon tail that flutters.
  ctx.strokeStyle = lower;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, s * 0.62);
  for (let k = 1; k <= 6; k++)
    ctx.lineTo(Math.sin(t * 2.6 + k * 1.1) * s * 0.09 * k * 0.5, s * (0.62 + k * 0.11));
  ctx.stroke();
  // The diamond: two papers, an outline and the cross spars, so it reads on a light page too.
  const diamond = () => {
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.55);
    ctx.lineTo(s * 0.4, -s * 0.12);
    ctx.lineTo(0, s * 0.45);
    ctx.lineTo(-s * 0.4, -s * 0.12);
    ctx.closePath();
  };
  diamond();
  ctx.fillStyle = lower;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.55);
  ctx.lineTo(s * 0.4, -s * 0.12);
  ctx.lineTo(-s * 0.4, -s * 0.12);
  ctx.closePath();
  ctx.fillStyle = upper;
  ctx.fill();
  // The small tail piece (puchar) under the point.
  ctx.beginPath();
  ctx.moveTo(-s * 0.12, s * 0.45);
  ctx.lineTo(s * 0.12, s * 0.45);
  ctx.lineTo(0, s * 0.64);
  ctx.closePath();
  ctx.fillStyle = upper;
  ctx.fill();
  ctx.strokeStyle = "rgb(40 26 14 / 0.5)";
  ctx.lineWidth = 0.9;
  diamond();
  ctx.stroke();
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.55);
  ctx.lineTo(0, s * 0.45);
  ctx.moveTo(-s * 0.4, -s * 0.12);
  ctx.lineTo(s * 0.4, -s * 0.12);
  ctx.stroke();
}

/** Kites cross the page slowly, one lane each, spread out so a few are always in the air. */
function kites(ctx: Ctx, n: number, w: number, h: number, time: number) {
  const small = w < 640;
  for (let i = 0; i < n; i++) {
    const r = (k: number) => seed(31 * i + k);
    const s = (small ? 24 : 32) * (0.85 + 0.3 * r(1));
    const dir = i % 2 ? -1 : 1;
    const speed = (small ? 16 : 24) * (0.8 + 0.4 * r(2));
    const span = w + 4 * s + w * 0.25;
    const along = frac((i + 0.6 * r(3)) / n + (time * speed) / span) * span - 2 * s;
    if (along > w + 2 * s) continue;
    const x = dir > 0 ? along : w - along;
    const lane = 0.14 + (0.5 * (i + 0.8 * r(4))) / n;
    const y = h * lane + Math.sin(time * (0.45 + 0.3 * r(5)) + i * 2) * s * 0.7;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(dir * 0.16 + Math.sin(time * (0.9 + 0.4 * r(6)) + i) * 0.14);
    kite(ctx, s, KITES[i % KITES.length]!, time * 2.4 + i, dir);
    ctx.restore();
  }
}

/** Pale ice blue shows on the cream page and on navy alike. White with a dark edge, tried first,
 * looked like rings and bubbles on cream. */
const ICE = "#9db8dc";

/** Six arms with a small V on each: the nearest flakes, so the snow reads as snow at a glance. */
function crystal(ctx: Ctx, x: number, y: number, r: number, turn: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  ctx.lineCap = "round";
  const arms = () => {
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const angle = (k * Math.PI) / 3;
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      ctx.moveTo(0, 0);
      ctx.lineTo(c * r, s * r);
      for (const side of [-0.7, 0.7]) {
        ctx.moveTo(c * r * 0.6, s * r * 0.6);
        ctx.lineTo(
          c * r * 0.6 + Math.cos(angle + side) * r * 0.3,
          s * r * 0.6 + Math.sin(angle + side) * r * 0.3,
        );
      }
    }
  };
  arms();
  ctx.strokeStyle = ICE;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}

/** The nearest flakes are crystals, the rest soft round ones without an edge. */
function flake(ctx: Ctx, i: number, w: number, h: number, time: number, strength = 1) {
  const { u, v, d, a } = traits(i);
  const y = falling(v, time, 14 + d * 26, h, 12);
  const x = u * w + Math.sin(time * (0.5 + d * 0.5) + a) * (8 + d * 14);
  ctx.globalAlpha = (0.7 + d * 0.3) * strength;
  if (d > 0.5) return crystal(ctx, x, y, 3 + d * 5, time * 0.4 + a);
  const r = 2.5 + d * 3;
  const soft = ctx.createRadialGradient(x, y, 0, x, y, r);
  soft.addColorStop(0, ICE);
  soft.addColorStop(0.45, ICE);
  soft.addColorStop(1, ICE + "00");
  dot(ctx, x, y, r, soft);
}

function petal(
  ctx: Ctx,
  i: number,
  w: number,
  h: number,
  time: number,
  fill: string,
  edge: string,
  leaf = false,
) {
  const { u, v, d, a } = traits(i);
  const y = falling(v, time, 12 + d * 20, h, 12);
  const x = u * w + Math.sin(time * (0.6 + d * 0.5) + a) * (12 + d * 16);
  const r = (2.8 + d * 2.6) * (leaf ? 1.45 : 1);
  const spin = time * (0.7 + d) + a;
  ctx.globalAlpha = 0.88;
  ctx.fillStyle = fill;
  ctx.strokeStyle = edge;
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  const width = leaf ? 0.34 : 0.4 + 0.4 * Math.abs(Math.sin(spin * 1.3));
  ctx.ellipse(x, y, r, r * width, spin, 0, tau);
  ctx.fill();
  ctx.stroke();
}

/** A diyo's light drifting up, for Tihar. */
function glow(ctx: Ctx, i: number, w: number, h: number, time: number) {
  const { u, v, d, a } = traits(i);
  const y = h - falling(v, time, 10 + d * 12, h, 12);
  const x = u * w + Math.sin(time * 0.6 + a) * 10;
  ctx.globalAlpha = 0.55 + 0.35 * Math.sin(time * (1.4 + d) + a);
  dot(ctx, x, y, 5 + d * 3, "rgb(255 190 80 / 0.28)");
  dot(ctx, x, y, 2 + d, "#ffcf5c");
  ctx.strokeStyle = "rgb(150 80 0 / 0.55)";
  ctx.lineWidth = 0.6;
  ctx.stroke();
}

/** A glass bead of a pote necklace, for Teej. */
function bead(ctx: Ctx, i: number, w: number, h: number, time: number, color: string) {
  const { u, v, d, a } = traits(i);
  const y = falling(v, time, 14 + d * 22, h, 10);
  const x = u * w + Math.sin(time * (0.5 + d * 0.4) + a) * 12;
  const r = 2.4 + d * 1.6;
  ctx.globalAlpha = 0.9;
  dot(ctx, x, y, r, color);
  ctx.strokeStyle = "rgb(70 8 36 / 0.55)";
  ctx.lineWidth = 0.7;
  ctx.stroke();
  dot(ctx, x - r * 0.3, y - r * 0.35, r * 0.3, "rgb(255 255 255 / 0.85)");
}

const POWDERS = ["#ff4fa3", "#ffd23f", "#3ee0cf", "#ff8a3d", "#a66bff"];

/** A soft cloud of colour rising and fading, for Holi. */
function puff(ctx: Ctx, i: number, w: number, h: number, time: number) {
  const { u, v, d, a } = traits(i);
  const t = frac(v + time * (0.035 + 0.035 * d));
  const x = u * w + Math.sin(a + t * 4) * 26;
  const y = h * (1.08 - 1.16 * t);
  const r = 9 + d * 13;
  const color = POWDERS[i % POWDERS.length]!;
  const fill = ctx.createRadialGradient(x, y, 0, x, y, r);
  fill.addColorStop(0, color);
  fill.addColorStop(1, color + "00");
  ctx.globalAlpha = Math.sin(t * Math.PI) * (0.32 + 0.22 * d);
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, tau);
  ctx.fill();
}

function star(ctx: Ctx, x: number, y: number, r: number, turn: number) {
  ctx.beginPath();
  for (let k = 0; k < 10; k++) {
    const reach = k % 2 ? r * 0.45 : r;
    const angle = turn + (k * Math.PI) / 5 - Math.PI / 2;
    ctx.lineTo(x + Math.cos(angle) * reach, y + Math.sin(angle) * reach);
  }
  ctx.closePath();
  ctx.fillStyle = "#e6b43c";
  ctx.fill();
  ctx.strokeStyle = "rgb(120 80 0 / 0.6)";
  ctx.lineWidth = 0.7;
  ctx.stroke();
}

/** The new moon's crescent: a disc less a smaller disc set off to one side. */
function crescent(ctx: Ctx, x: number, y: number, r: number) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, tau);
  ctx.clip();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, tau);
  ctx.moveTo(x + r * 1.3, y - r * 0.22);
  ctx.arc(x + r * 0.45, y - r * 0.22, r * 0.85, 0, tau);
  ctx.fillStyle = "#d39b1c";
  ctx.fill("evenodd");
  ctx.restore();
}

/** Stars and crescents drifting down and twinkling, for Eid. */
function eid(ctx: Ctx, i: number, w: number, h: number, time: number) {
  const { u, v, d, a } = traits(i);
  const y = falling(v, time, 7 + d * 12, h, 10);
  const x = u * w + Math.sin(time * 0.4 + a) * 10;
  ctx.globalAlpha = 0.6 + 0.35 * Math.sin(time * (1.1 + d) + a);
  if (i % 3 === 0) crescent(ctx, x, y, 4 + d * 3);
  else star(ctx, x, y, 3.2 + d * 2.6, time * 0.25 + a);
}

/** A scrap of paper tumbling down: confetti for New Year, prayer flags for Lhosar. */
function scrap(
  ctx: Ctx,
  i: number,
  w: number,
  h: number,
  time: number,
  fill: string,
  slow: boolean,
) {
  const { u, v, d, a } = traits(i);
  const y = falling(v, time, slow ? 10 + d * 14 : 28 + d * 36, h, 10);
  const x = u * w + Math.sin(time * (0.9 + d) + a) * (slow ? 16 : 14);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(slow ? Math.sin(time * 1.3 + a) * 0.5 : time * (0.7 + d) + a);
  if (slow) ctx.scale(Math.cos(time * (1.6 + d) + a), 1);
  else ctx.scale(1, Math.cos(time * (2.2 + 2.5 * d) + a));
  ctx.globalAlpha = 0.9;
  ctx.fillStyle = fill;
  const [cw, ch] = slow ? [6, 8] : [4, 9];
  ctx.fillRect(-cw / 2, -ch / 2, cw, ch);
  ctx.strokeStyle = "rgb(0 0 0 / 0.22)";
  ctx.lineWidth = 0.5;
  ctx.strokeRect(-cw / 2, -ch / 2, cw, ch);
  ctx.restore();
}

const CONFETTI = ["#f4c542", "#c0c7d1", "#ff6fae", "#4ea8de", "#57cc99"];
const FLAGS = ["#2b6cb0", "#f7f3e8", "#d64541", "#2f9e5b", "#f2c12e"];

/** Paints one frame of the page's festival layer, in CSS pixels. */
export function paintSky(ctx: Ctx, theme: Theme, w: number, h: number, time: number) {
  ctx.clearRect(0, 0, w, h);
  const n = skyCount(theme, w, h);
  if (!n) return;
  ctx.save();
  if (theme === "dashain") kites(ctx, n, w, h, time);
  else
    for (let i = 0; i < n; i++) {
      if (theme === "christmas") flake(ctx, i, w, h, time);
      else if (theme === "losar") {
        if (i % 2) flake(ctx, i, w, h, time, 0.8);
        else scrap(ctx, i, w, h, time, FLAGS[(i / 2) % FLAGS.length]!, true);
      } else if (theme === "teej") {
        if (i % 2) bead(ctx, i, w, h, time, ["#2a9d5c", "#e6b43c"][(i >> 1) % 2]!);
        else petal(ctx, i, w, h, time, i % 4 ? "#f0476f" : "#d81e4b", "rgb(110 10 40 / 0.5)");
      } else if (theme === "tihar") {
        if (i % 4 === 3) glow(ctx, i, w, h, time);
        else petal(ctx, i, w, h, time, i % 2 ? "#ffbf3c" : "#ff9f1c", "rgb(150 70 0 / 0.55)");
      } else if (theme === "nepali_new_year") {
        if (i % 5 === 4) petal(ctx, i, w, h, time, "#4e9a43", "rgb(30 70 20 / 0.5)", true);
        else
          petal(
            ctx,
            i,
            w,
            h,
            time,
            ["#d62839", "#f25c78", "#c9184a"][i % 3]!,
            "rgb(110 10 30 / 0.5)",
          );
      } else if (theme === "chhath") {
        if (i % 3 === 2) petal(ctx, i, w, h, time, "#5a9e4b", "rgb(30 70 20 / 0.5)", true);
        else petal(ctx, i, w, h, time, i % 2 ? "#ffc43d" : "#f6a01a", "rgb(140 80 0 / 0.5)");
      } else if (theme === "holi") puff(ctx, i, w, h, time);
      else if (theme === "eid") eid(ctx, i, w, h, time);
      else scrap(ctx, i, w, h, time, CONFETTI[i % CONFETTI.length]!, false);
    }
  ctx.restore();
}
