import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

import { themes, type Theme } from "../features/sales/FestivalArt";
import {
  arriveBy,
  calendarCovers,
  FESTIVAL_DATES,
  festivalFor,
  festivalOn,
  festivalsFor,
  festivalsNear,
  KNOWN_TO,
  nextFestival,
  nextLooks,
  suggestTheme,
} from "../features/sales/festivalCalendar";
import { skinMode, skyMoves } from "../features/sales/festivalSkin";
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

describe("what the shop wears on a day", () => {
  const themeOn = (day: string) => festivalOn(day)?.theme;

  it("dresses for a festival from two weeks before it until its last day", () => {
    expect(themeOn("2026-12-10")).toBeUndefined();
    expect(themeOn("2026-12-11")).toBe("christmas");
    expect(themeOn("2026-12-25")).toBe("christmas");
    expect(themeOn("2027-01-01")).toBe("new_year");
    expect(themeOn("2027-01-02")).toBeUndefined();
    expect(themeOn("2027-08-19")).toBeUndefined();
    expect(themeOn("2027-08-20")).toBe("teej");
    expect(themeOn("2027-09-03")).toBe("teej");
  });

  it("treats Christmas and New Year as one season, with Tamu Lhosar on its own day", () => {
    const worn = ["2026-12-25", "2026-12-26", "2026-12-29", "2026-12-30", "2026-12-31"];
    expect(worn.map(themeOn)).toEqual(["christmas", "new_year", "new_year", "losar", "new_year"]);
    const later = ["2027-12-25", "2027-12-26", "2027-12-30", "2028-01-01"].map(themeOn);
    expect(later).toEqual(["christmas", "new_year", "losar", "new_year"]);
  });

  it("shares the days before two festivals that fall together, half each", () => {
    // Gyalpo Lhosar and Eid both start on 9 March 2027; Holi follows them.
    const march = ["2027-02-23", "2027-03-02", "2027-03-03", "2027-03-09", "2027-03-10"];
    expect(march.map(themeOn)).toEqual(["losar", "losar", "eid", "eid", "eid"]);
    expect(themeOn("2027-03-11")).toBe("holi");
    // In 2028 Lhosar starts a day earlier: that day is its own.
    const next = ["2028-02-12", "2028-02-19", "2028-02-20", "2028-02-26", "2028-02-27"];
    expect(next.map(themeOn)).toEqual(["losar", "losar", "eid", "losar", "eid"]);
    expect(themeOn("2028-02-28")).toBe("eid");
  });

  it("gives every festival at least a week, or its own day beside a bigger season", () => {
    const days = new Map<string, number>();
    for (let at = Date.UTC(2026, 9, 1); at <= Date.UTC(2028, 3, 14); at += 86_400_000) {
      const worn = festivalOn(new Date(at).toISOString().slice(0, 10));
      if (worn) days.set(worn.theme + worn.from, (days.get(worn.theme + worn.from) ?? 0) + 1);
    }
    for (const f of FESTIVAL_DATES.filter((f) => f.to <= KNOWN_TO)) {
      const least = { losar: 1, chhath: 2, new_year: 6 }[f.theme as string] ?? 7;
      expect(days.get(f.theme + f.from) ?? 0, f.theme + f.from).toBeGreaterThanOrEqual(least);
    }
  });

  it("greets for every festival of a day, the one the shop wears first", () => {
    const greets = (day: string) => festivalsFor("calendar", day).map((f) => f.theme);
    expect(greets("2027-03-08")).toEqual(["eid"]);
    expect(greets("2027-03-09")).toEqual(["eid", "losar"]);
    expect(greets("2027-03-10")).toEqual(["eid"]);
    expect(greets("2026-12-30")).toEqual(["losar"]);
    expect(greets("2027-01-12")).toEqual([]);
    // The admin's own choice stands alone.
    expect(festivalsFor("holi", "2027-03-09").map((f) => f.theme)).toEqual(["holi"]);
    expect(festivalsFor("classic", "2027-03-09")).toEqual([]);
  });

  it("wears Dashain and Tihar in full, and the others in full on their last three days", () => {
    const full = (day: string) => festivalFor("calendar", day)?.full;
    expect(full("2027-09-16")).toBe(true); // Dashain, two weeks before
    expect(full("2027-10-15")).toBe(true); // Tihar
    expect(["2026-12-11", "2026-12-22", "2026-12-23", "2026-12-25"].map(full)).toEqual([
      false,
      false,
      true,
      true,
    ]);
    expect(full("2027-03-22")).toBe(true); // Holi's second day
    // Chosen by hand: the admin wants to see it.
    expect(festivalFor("losar", "2027-01-17")?.full).toBe(true);
  });

  it("follows the admin's choice over the calendar", () => {
    expect(festivalFor("calendar", "2026-12-22")).toEqual({
      theme: "christmas",
      date: { theme: "christmas", from: "2026-12-25", to: "2026-12-25" },
      full: false,
    });
    expect(festivalFor("classic", "2026-12-22")).toBeUndefined();
    expect(festivalFor("calendar", "2027-01-17")).toBeUndefined();
    expect(festivalFor("losar", "2027-01-17")).toMatchObject({
      theme: "losar",
      date: { from: "2027-02-07" },
    });
  });

  it("names no date for a festival chosen by hand that is more than a month away", () => {
    expect(festivalFor("holi", "2027-02-18")).toMatchObject({ theme: "holi", date: undefined });
    expect(festivalFor("holi", "2027-02-19")?.date?.from).toBe("2027-03-21");
    // After the last date the table knows.
    expect(festivalFor("teej", "2027-09-04")).toMatchObject({ theme: "teej", date: undefined });
  });

  it("wants things there the day before: before Tika at Dashain, before the first day else", () => {
    const by = (theme: "christmas" | "dashain" | "tihar") =>
      arriveBy(nextFestival(theme, "2027-01-02")!);
    expect(by("christmas")).toBe("2027-12-24");
    expect(by("dashain")).toBe("2027-10-09"); // Tika on 10 October; Ghatasthapana is 30 September
    expect(by("tihar")).toBe("2027-10-28");
  });

  it("tells the admin what comes next, and for which days", () => {
    const next = nextLooks("2026-12-22", 4);
    expect(next.map((look) => [look.festival.theme, look.from, look.to])).toEqual([
      ["christmas", "2026-12-22", "2026-12-25"],
      ["new_year", "2026-12-26", "2026-12-29"],
      ["losar", "2026-12-30", "2026-12-30"],
      ["new_year", "2026-12-31", "2027-01-01"],
    ]);
    expect(nextLooks("2028-05-01", 4)).toEqual([]);
  });

  it("keeps the table in order, with every festival in it", () => {
    const starts = FESTIVAL_DATES.map((f) => f.from);
    expect(starts).toEqual([...starts].sort());
    for (const f of FESTIVAL_DATES) {
      expect(f.from <= f.to, f.from).toBe(true);
      if (f.needed) expect(f.from <= f.needed && f.needed <= f.to, f.from).toBe(true);
    }
    const festivals = Object.keys(themes).filter((t) => t !== "classic");
    expect(new Set(FESTIVAL_DATES.map((f) => f.theme))).toEqual(new Set(festivals));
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

  it("moves nothing on a product's page, where a shopper reads and decides", () => {
    expect(skyMoves("/products/kettle")).toBe(false);
    for (const path of ["/", "/products", "/c/kitchen", "/gifts/dashain", "/cart"])
      expect(skyMoves(path), path).toBe(true);
    for (const path of ["/checkout", "/messages/t1", "/admin"])
      expect(skyMoves(path), path).toBe(false);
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
