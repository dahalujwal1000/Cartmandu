import type { Theme } from "./FestivalArt";

// Repeatable positions keep each layer stable when the banner resizes.
const tau = Math.PI * 2;
const frac = (x: number) => x - Math.floor(x);
function seed(i: number) {
  return frac(Math.sin(i * 127.1 + 311.7) * 43758.5453);
}
const particles = Array.from({ length: 230 }, (_, i) => ({
  u: seed(4 * i),
  v: seed(4 * i + 1),
  depth: seed(4 * i + 2),
  phase: tau * seed(4 * i + 3),
}));
const powders = ["#ff62ad", "#ffe67b", "#57f0ea", "#ff985b"];

function spark(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, tau);
  ctx.fill();
}

// Drag slows the radial expansion. Gravity bends the ends of the longer trails.
function firework(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  age: number,
  color: string,
) {
  if (age < 0.18) {
    const f = age / 0.18;
    const rocketY = y + r * 1.6 * (1 - f) * (1 - f);
    ctx.globalAlpha = Math.min(1, f * 5);
    ctx.fillStyle = color;
    ctx.fillRect(x, rocketY, 1, 12 * (1 - f) + 2);
    spark(ctx, x, rocketY, 1.6, "#fff6cb");
    return;
  }
  const t = (age - 0.18) / 0.82;
  ctx.lineWidth = 1.25;
  ctx.strokeStyle = color;
  for (let i = 0; i < 38; i++) {
    const angle = (tau * i) / 38;
    const speed = r * (0.48 + seed(i) * 0.58);
    const dx = Math.cos(angle) * speed;
    const dy = Math.sin(angle) * speed;
    const tail = Math.max(0, t - 0.07);
    const reach = 1 - Math.exp(-4 * t);
    const start = 1 - Math.exp(-4 * tail);
    const px = x + dx * reach;
    const py = y + dy * reach + r * t * t * 0.52;
    ctx.globalAlpha =
      Math.min(1, Math.max(0, (1 - t) * 1.45)) * (0.76 + 0.24 * Math.cos(i + t * 18));
    ctx.beginPath();
    ctx.moveTo(x + dx * start, y + dy * start + r * tail * tail * 0.52);
    ctx.lineTo(px, py);
    ctx.stroke();
    spark(ctx, px, py, i % 2 ? 1 : 1.5, i % 3 ? color : "#fff9e2");
  }
}

// Coordinates are CSS pixels. The expensive layer stays inside the banner.
export function paintFestival(
  ctx: CanvasRenderingContext2D,
  theme: Theme,
  w: number,
  h: number,
  time: number,
) {
  ctx.clearRect(0, 0, w, h);
  const snow = theme === "christmas" || theme === "losar";
  const count = Math.min(particles.length, Math.ceil(((w * h) / 1750 + 27) * (snow ? 1.6 : 0.52)));
  ctx.save();
  if (theme === "new_year") {
    const r = Math.min(h * 0.32, w * 0.12);
    firework(ctx, w * 0.55, h * 0.47, r, frac(time / 3.7 + 0.24), "#ffcb72");
    firework(ctx, w * 0.35, h * 0.31, r * 0.63, frac(time / 4.8 + 0.72), "#8fe3ff");
  }
  for (const [i, p] of particles.entries()) {
    if (i >= count) break;
    const { u, v, depth: d, phase: a } = p;
    const drift = Math.sin(time * (0.45 + d * 0.45) + a);
    const pulse = (1 + Math.sin(time * (1.3 + d) + a)) / 2;
    const x = u * w;
    const y = v * h;
    if (snow) {
      const z = d * d;
      const fall = frac(v + (time * (11 + z * 36)) / (h + 14));
      const px = x + drift * (6 + z * 15) + Math.sin(time * 0.5) * 9;
      const py = fall * (h + 14) - 7;
      ctx.globalAlpha = (0.34 + z * 0.58) * (theme === "losar" ? 0.64 : 1);
      const radius = 0.65 + z * 1.8;
      if (z > 0.83) {
        spark(ctx, px, py, radius * 2, "#ffffff24");
        spark(ctx, px, py, radius * 1.4, "#ffffff58");
      }
      spark(ctx, px, py, radius, "#fff");
    } else if (theme === "dashain" || theme === "nepali_new_year" || theme === "teej") {
      const fall = frac(v + time * (0.07 + d * 0.07));
      ctx.globalAlpha = 0.55 + d * 0.4;
      ctx.fillStyle =
        theme === "dashain" ? (i % 2 ? "#ffdc80" : "#ff9c46") : i % 2 ? "#ff83a3" : "#ffd1cf";
      ctx.beginPath();
      ctx.ellipse(
        frac(u + fall * 0.31) * w + drift * 14,
        fall * (h + 16) - 8,
        1.9 + d * 4,
        0.65 + pulse * 1.5,
        time * (0.6 + d) + a,
        0,
        tau,
      );
      ctx.fill();
    } else if (theme === "holi") {
      const t = frac(v + time * (0.16 + 0.14 * d));
      ctx.globalAlpha = Math.sin(t * Math.PI) * 0.84;
      spark(
        ctx,
        x + Math.sin(a) * t * 65,
        h * (1 - 1.15 * t) + drift * 8,
        1.1 + d * 3,
        powders[i % 4]!,
      );
    } else if (theme === "chhath") {
      const ray = frac(v + time * 0.12);
      ctx.globalAlpha = 0.75 * pulse * Math.sin(ray * Math.PI);
      ctx.fillStyle = "#ffdb81";
      ctx.fillRect(x + drift * 12, h * (0.61 + 0.39 * ray), 4 + ray * d * 27, 0.7 + ray * 1.8);
    } else {
      const rising = theme === "tihar";
      const py = rising ? h * (1 - frac(v + time * (0.055 + d * 0.08))) : y;
      const px = x + (rising ? drift * 12 : 0);
      ctx.globalAlpha = (0.12 + 0.85 * pulse) * Math.sin((Math.PI * py) / h);
      spark(ctx, px, py, 1 + d * 4, "#ffd59430");
      spark(ctx, px, py, 0.7 + 1.2 * d, "#ffeeb2");
      if (i % 5 === 0 && !rising) {
        ctx.fillStyle = "#fff6d9";
        const arm = pulse * (2 + 4 * d);
        ctx.fillRect(px - 0.55, py - arm, 1.1, 2 * arm);
        ctx.fillRect(px - arm, py - 0.55, 2 * arm, 1.1);
      }
    }
  }
  ctx.restore();
}
