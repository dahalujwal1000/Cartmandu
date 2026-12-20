import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

import { themes, type Theme } from "../features/sales/FestivalArt";
import {
  calendarCovers,
  festivalsNear,
  nextFestival,
  suggestTheme,
} from "../features/sales/festivalCalendar";
import { skinMode } from "../features/sales/festivalSkin";
import { skyCount } from "../features/sales/festivalSky";

/** Festival themes: legible on every background, told apart by colour alone, and suggested from
 * the sale's own dates (DESIGN.md, Festival themes). */

const WHITE = "#ffffff";
const GOLD = "#e8a947"; // brass-400: the hero's accent words and its main button
const LEDE = "#d9d9ec"; // brand-100: the hero's supporting line

function channel(value: number) {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}
function rgb(hex: string) {
  return [1, 3, 5].map((i) => channel(parseInt(hex.slice(i, i + 2), 16))) as [
    number,
    number,
    number,
  ];
}
function luminance(hex: string) {
  const [r, g, b] = rgb(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
it("keeps store controls, prices and ratings legible on paper and white", () => {
  const palette = readFileSync("src/styles/index.css", "utf8");
  function token(name: string) {
    const value = palette.match(new RegExp("--color-" + name + ": *(#[a-f0-9]{6});"))?.[1];
    if (!value) throw new Error("Missing colour " + name);
    return value;
  }
  for (const background of [WHITE, token("stone-50")]) {
    expect(contrast(token("control"), background)).toBeGreaterThanOrEqual(3);
    expect(contrast(token("stone-500"), background)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token("brass-700"), background)).toBeGreaterThanOrEqual(4.5);
  }
});

function lab(hex: string) {
  const [r, g, b] = rgb(hex);
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
  const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)] as [number, number, number];
}
const rad = (deg: number) => (deg * Math.PI) / 180;
/** CIEDE2000 colour difference (Sharma, Wu and Dalal 2005). */
function deltaE2000(a: string, b: string) {
  const [l1, a1, b1] = lab(a);
  const [l2, a2, b2] = lab(b);
  const cBar = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2;
  const g = 0.5 * (1 - Math.sqrt(cBar ** 7 / (cBar ** 7 + 25 ** 7)));
  const [a1p, a2p] = [(1 + g) * a1, (1 + g) * a2];
  const [c1p, c2p] = [Math.hypot(a1p, b1), Math.hypot(a2p, b2)];
  const hue = (x: number, y: number) => ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  const [h1p, h2p] = [hue(a1p, b1), hue(a2p, b2)];
  let dh = h2p - h1p;
  if (c1p * c2p === 0) dh = 0;
  else if (dh > 180) dh -= 360;
  else if (dh < -180) dh += 360;
  const dHp = 2 * Math.sqrt(c1p * c2p) * Math.sin(rad(dh / 2));
  const lBar = (l1 + l2) / 2;
  const cBarP = (c1p + c2p) / 2;
  let hBar = h1p + h2p;
  if (c1p * c2p !== 0)
    hBar =
      Math.abs(h1p - h2p) <= 180
        ? (h1p + h2p) / 2
        : h1p + h2p < 360
          ? (h1p + h2p + 360) / 2
          : (h1p + h2p - 360) / 2;
  const t =
    1 -
    0.17 * Math.cos(rad(hBar - 30)) +
    0.24 * Math.cos(rad(2 * hBar)) +
    0.32 * Math.cos(rad(3 * hBar + 6)) -
    0.2 * Math.cos(rad(4 * hBar - 63));
  const sl = 1 + (0.015 * (lBar - 50) ** 2) / Math.sqrt(20 + (lBar - 50) ** 2);
  const sc = 1 + 0.045 * cBarP;
  const sh = 1 + 0.015 * cBarP * t;
  const rt =
    -Math.sin(rad(60 * Math.exp(-(((hBar - 275) / 25) ** 2)))) *
    2 *
    Math.sqrt(cBarP ** 7 / (cBarP ** 7 + 25 ** 7));
  const [dl, dc, dhh] = [(l2 - l1) / sl, (c2p - c1p) / sc, dHp / sh];
  return Math.sqrt(dl ** 2 + dc ** 2 + dhh ** 2 + rt * dc * dhh);
}

describe("festival theme colours", () => {
  const entries = Object.entries(themes) as [Theme, string][];

  it("keep the hero's white, gold and supporting text legible", () => {
    const below = (ink: string, ratio: number) =>
      entries.filter(([, colour]) => contrast(ink, colour) < ratio).map(([theme]) => theme);
    expect(below(WHITE, 7)).toEqual([]);
    // The gold words are display-sized and the button is a large target: 3:1 (WCAG 1.4.3, 1.4.11).
    expect(below(GOLD, 3)).toEqual([]);
    expect(below(LEDE, 4.5)).toEqual([]);
  });

  it("can be told apart by colour alone", () => {
    const close = entries.flatMap(([a, x], i) =>
      entries
        .slice(i + 1)
        .filter(([, y]) => deltaE2000(x, y) < 9)
        .map(([b]) => `${a}/${b}`),
    );
    expect(close).toEqual([]);
  });

  it("measures differences the way the palette review did", () => {
    // The pair the review flagged as near-identical, before this palette.
    expect(deltaE2000("#811e33", "#84283f")).toBeCloseTo(3.2, 1);
    expect(deltaE2000("#ffffff", "#ffffff")).toBe(0);
  });
});

describe("festival calendar", () => {
  it("suggests Christmas for the week before it", () => {
    expect(suggestTheme("2026-12-18", "2026-12-19")?.theme).toBe("christmas");
  });

  it("lists every festival near the dates, nearest first, once each", () => {
    expect(festivalsNear("2026-12-18", "2026-12-19").map((f) => [f.theme, f.from])).toEqual([
      ["christmas", "2026-12-25"],
      ["losar", "2026-12-30"],
      ["new_year", "2027-01-01"],
    ]);
  });

  it("suggests the festival a sale leads up to", () => {
    expect(suggestTheme("2026-10-01", "2026-10-09")?.theme).toBe("dashain");
    expect(suggestTheme("2027-05-05", "2027-05-12")?.theme).toBe("eid");
  });

  it("prefers the festival the sale covers most when two overlap it", () => {
    expect(suggestTheme("2026-11-01", "2026-11-20")?.theme).toBe("tihar");
    expect(suggestTheme("2026-11-13", "2026-11-16")?.theme).toBe("chhath");
  });

  it("still matches a festival that ended a few days before the sale, but not weeks before", () => {
    expect(festivalsNear("2026-12-27", "2026-12-28").map((f) => f.theme)).toContain("christmas");
    expect(festivalsNear("2027-01-10", "2027-01-12").map((f) => f.theme)).not.toContain(
      "christmas",
    );
  });

  it("suggests nothing far from any festival", () => {
    expect(suggestTheme("2027-06-10", "2027-06-15")).toBeUndefined();
  });

  it("names the next date of a festival theme", () => {
    expect(nextFestival("eid", "2026-12-18")?.from).toBe("2027-03-09");
    expect(nextFestival("dashain", "2026-12-18")?.from).toBe("2027-09-30");
    expect(nextFestival("christmas", "2027-12-26")).toBeUndefined();
  });

  it("claims nothing for dates outside its table", () => {
    expect(calendarCovers("2026-12-18", "2026-12-19")).toBe(true);
    expect(calendarCovers("2035-12-20", "2035-12-25")).toBe(false);
    expect(festivalsNear("2035-12-20", "2035-12-25")).toEqual([]);
  });
});

describe("festival skin across the shop", () => {
  it("dresses shopping pages and keeps paying, tracking and chat calm", () => {
    for (const path of ["/", "/products", "/products/kettle", "/c/kitchen", "/cart", "/orders"])
      expect(skinMode(path), path).toBe("festive");
    for (const path of ["/deals", "/sale/dashain-sale", "/wishlist", "/account", "/login"])
      expect(skinMode(path), path).toBe("festive");
    for (const path of ["/checkout", "/checkout/payment/p1", "/pay/mock", "/orders/o1"])
      expect(skinMode(path), path).toBe("calm");
    for (const path of ["/orders/o1/receipt", "/messages", "/messages/t1"])
      expect(skinMode(path), path).toBe("calm");
  });

  it("leaves seller, admin and rider panels plain", () => {
    for (const path of ["/seller", "/seller/sales", "/admin", "/admin/sales", "/rider/tasks/t1"])
      expect(skinMode(path), path).toBeUndefined();
  });

  it("keeps the moving layer light, and lighter on phones", () => {
    const festivals = (Object.keys(themes) as Theme[]).filter((t) => t !== "classic");
    for (const theme of festivals) {
      const phone = skyCount(theme, 390, 844);
      const desktop = skyCount(theme, 1366, 900);
      expect(phone, theme).toBeGreaterThanOrEqual(2);
      expect(phone, theme).toBeLessThan(desktop);
      expect(skyCount(theme, 3840, 2160), theme).toBeLessThanOrEqual(48);
    }
    // A few kites at a time: two on a phone, three on a desktop.
    expect([skyCount("dashain", 390, 844), skyCount("dashain", 1366, 900)]).toEqual([2, 3]);
    expect(skyCount("classic", 1366, 900)).toBe(0);
  });
});
