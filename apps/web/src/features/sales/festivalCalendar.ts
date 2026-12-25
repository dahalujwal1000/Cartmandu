import type { ShopLook } from "../../api/client";
import type { Theme } from "./FestivalArt";

export type FestivalTheme = Exclude<Theme, "classic">;

/** One festival on Kathmandu calendar days, `from` to `to` inclusive ("YYYY-MM-DD"). */
export interface FestivalDate {
  theme: FestivalTheme;
  from: string;
  to: string;
  /** The day people need their things by, when it is not the first. */
  needed?: string;
  /** The first and last day the shop dresses up for it, when it shares the two weeks before it
   * with another festival. The shop also wears it on its own days (festivalOn). */
  leadFrom?: string;
  leadTo?: string;
}

/**
 * When each festival falls: it decides what the shop wears and until when to order for it
 * (ADR 0038), and lets the sale form suggest a theme from the sale's dates and say when a chosen
 * theme does not fit them (DESIGN.md, Festival themes).
 *
 * Official: Government of Nepal, Ministry of Home Affairs, public holidays for 2083 BS
 * (14 April 2026 to 13 April 2027, notice of 2082/11/18), as listed at
 * https://pradhanlaw.com/publications/list-of-public-holidays-2083-202627.
 * Estimated: later dates follow published panchang and almanac estimates, and every Eid date
 * depends on the moon being sighted, so each spans two days. Replace them with the 2084 BS
 * list when the ministry publishes it, and extend the table before April 2028.
 */
export const FESTIVAL_DATES: readonly FestivalDate[] = [
  // Ghatasthapana; holiday 17-23 Oct; Tika on the 20th.
  { theme: "dashain", from: "2026-10-11", to: "2026-10-23", needed: "2026-10-20" },
  { theme: "tihar", from: "2026-11-08", to: "2026-11-12" },
  { theme: "chhath", from: "2026-11-15", to: "2026-11-15" },
  { theme: "christmas", from: "2026-12-25", to: "2026-12-25" },
  // Christmas and New Year are one season, and Tamu Lhosar has its own day in it.
  { theme: "losar", from: "2026-12-30", to: "2026-12-30", leadFrom: "2026-12-30" },
  { theme: "new_year", from: "2027-01-01", to: "2027-01-01", leadFrom: "2026-12-26" },
  { theme: "losar", from: "2027-02-07", to: "2027-02-07" }, // Sonam Lhosar
  // Gyalpo Lhosar and Eid al-Fitr (estimated) fall together, so they share the days before.
  { theme: "losar", from: "2027-03-09", to: "2027-03-09", leadTo: "2027-03-02" },
  { theme: "eid", from: "2027-03-09", to: "2027-03-10", leadFrom: "2027-03-03" },
  { theme: "holi", from: "2027-03-21", to: "2027-03-22" }, // hills, then Terai
  { theme: "nepali_new_year", from: "2027-04-14", to: "2027-04-14" }, // 2084 BS
  { theme: "eid", from: "2027-05-16", to: "2027-05-17" }, // Eid al-Adha, estimated
  // Estimated from here on.
  { theme: "teej", from: "2027-09-03", to: "2027-09-03" }, // Haritalika Teej
  { theme: "dashain", from: "2027-09-30", to: "2027-10-12", needed: "2027-10-10" }, // Tika
  { theme: "tihar", from: "2027-10-29", to: "2027-11-02" },
  { theme: "chhath", from: "2027-11-04", to: "2027-11-04" },
  { theme: "christmas", from: "2027-12-25", to: "2027-12-25" },
  { theme: "losar", from: "2027-12-30", to: "2027-12-30", leadFrom: "2027-12-30" }, // Tamu
  { theme: "new_year", from: "2028-01-01", to: "2028-01-01", leadFrom: "2027-12-26" },
  { theme: "losar", from: "2028-01-27", to: "2028-01-27" }, // Sonam Lhosar
  { theme: "losar", from: "2028-02-26", to: "2028-02-27", leadTo: "2028-02-19" }, // Gyalpo
  { theme: "eid", from: "2028-02-27", to: "2028-02-28", leadFrom: "2028-02-20" }, // Eid al-Fitr
  { theme: "holi", from: "2028-03-10", to: "2028-03-11" },
  { theme: "nepali_new_year", from: "2028-04-13", to: "2028-04-14" }, // 2085 BS
  { theme: "eid", from: "2028-05-05", to: "2028-05-06" }, // Eid al-Adha
];

/** The days the table is complete for. Outside them it says nothing either way. */
const KNOWN_FROM = "2026-10-01";
export const KNOWN_TO = "2028-04-14";
/** Shoppers buy for a festival in the weeks before it, so a sale can lead up to one by three
 * weeks, and may run on for a few days after it. */
const LEAD_DAYS = 21;
const TRAIL_DAYS = 7;
/** The last tie-break: the order the picker lists the themes in. */
const ORDER: readonly FestivalTheme[] = [
  "teej",
  "dashain",
  "tihar",
  "nepali_new_year",
  "holi",
  "chhath",
  "losar",
  "eid",
  "christmas",
  "new_year",
];

const DAY = 86_400_000;
const day = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1) / DAY;
};
const iso = (days: number) => new Date(days * DAY).toISOString().slice(0, 10);

/**
 * Festivals a sale on these Kathmandu days (inclusive) fits: one it overlaps, one starting at
 * most three weeks after it ends, or one that ended at most a week before it starts. Nearest
 * first, then the one the sale covers most, then the earlier; each theme once.
 */
export function festivalsNear(start: string, end: string): FestivalDate[] {
  const [s, e] = [day(start), day(end)];
  const fits = FESTIVAL_DATES.flatMap((festival) => {
    const [from, to] = [day(festival.from), day(festival.to)];
    const gap = from > e ? from - e : to < s ? s - to : 0;
    const limit = from > e ? LEAD_DAYS : TRAIL_DAYS;
    const overlap = Math.max(0, Math.min(to, e) - Math.max(from, s) + 1);
    return gap <= limit ? [{ festival, gap, overlap, from }] : [];
  });
  fits.sort(
    (a, b) =>
      a.gap - b.gap ||
      b.overlap - a.overlap ||
      a.from - b.from ||
      ORDER.indexOf(a.festival.theme) - ORDER.indexOf(b.festival.theme),
  );
  const seen = new Set<FestivalTheme>();
  return fits.flatMap(({ festival }) => {
    if (seen.has(festival.theme)) return [];
    seen.add(festival.theme);
    return [festival];
  });
}

/** The theme to start from for these dates, if a festival is near them. */
export function suggestTheme(start: string, end: string): FestivalDate | undefined {
  return festivalsNear(start, end)[0];
}

/** The next time this festival falls, on or after the given day, if the table knows it. */
export function nextFestival(theme: FestivalTheme, onOrAfter: string): FestivalDate | undefined {
  return FESTIVAL_DATES.find((f) => f.theme === theme && f.to >= onOrAfter);
}

/** Whether the table is complete for these days, so "no festival is near" can be said. */
export function calendarCovers(start: string, end: string): boolean {
  return start >= KNOWN_FROM && end <= KNOWN_TO;
}

// --- What the shop wears (ADR 0038) --------------------------------------------------------------

/** The shop dresses for a festival from two weeks before it. */
const LOOK_LEAD_DAYS = 14;
/** A festival the admin chose by hand may be far off. Its date is only worth telling, and only
 * reads as this year's, when it is at most about a month away. */
const DATED_DAYS = 30;

/** Festivals big enough to be worn in full from the first day. The others start light and are
 * worn in full on their last days. */
const LONG: readonly FestivalTheme[] = ["dashain", "tihar"];
const FULL_DAYS = 3;

/** Whether this is one of the festival's own days. */
function isOn(f: FestivalDate, today: string): boolean {
  return f.from <= today && today <= f.to;
}

/** Whether the shop dresses up for the festival on this day. */
function leadsUp(f: FestivalDate, today: string): boolean {
  const start = f.leadFrom ?? iso(day(f.from) - LOOK_LEAD_DAYS);
  return start <= today && today <= (f.leadTo ?? f.to);
}

/** The festival whose look the calendar gives the shop on this Kathmandu day: from two weeks
 * before it until its last day. A festival on its own day comes before one still to come. Of two
 * on the same day it is the one the shop is dressed for already, else the one that starts first. */
export function festivalOn(today: string): FestivalDate | undefined {
  const rank = (f: FestivalDate) => (isOn(f, today) ? 2 : 0) + (leadsUp(f, today) ? 1 : 0);
  return FESTIVAL_DATES.reduce<FestivalDate | undefined>((best, f) => {
    const place = rank(f);
    return place && place > (best ? rank(best) : 0) ? f : best;
  }, undefined);
}

export interface ShopFestival {
  theme: FestivalTheme;
  /** When it is, if the calendar knows and it is near. */
  date?: FestivalDate;
  /** Worn in full: with the light moving layer over the page's ground too. */
  full: boolean;
}

/** A festival of the calendar as the shop wears it on this day. */
function wornOn(date: FestivalDate, today: string): ShopFestival {
  const full = LONG.includes(date.theme) || day(date.from) - day(today) < FULL_DAYS;
  return { theme: date.theme, date, full };
}

/** The festival the shop wears on this day, if any: the admin's own choice, or the calendar's. */
export function festivalFor(look: ShopLook, today: string): ShopFestival | undefined {
  if (look === "classic") return undefined;
  if (look === "calendar") {
    const date = festivalOn(today);
    return date && wornOn(date, today);
  }
  const next = nextFestival(look, today);
  const near = next && day(next.from) - day(today) <= DATED_DAYS;
  return { theme: look, date: near ? next : undefined, full: true };
}

/** Every festival to greet for on this day, the one the shop wears first: two can fall on the
 * same day. */
export function festivalsFor(look: ShopLook, today: string): ShopFestival[] {
  const worn = festivalFor(look, today);
  if (!worn || look !== "calendar") return worn ? [worn] : [];
  const others = FESTIVAL_DATES.filter((f) => isOn(f, today) && f !== worn.date);
  return [worn, ...others.map((date) => wornOn(date, today))];
}

/** The day by which shopping for a festival should have arrived: the day before it is needed. */
export function arriveBy(festival: FestivalDate): string {
  return iso(day(festival.needed ?? festival.from) - 1);
}

/** The last day to order something that takes this long, for it to arrive in time. */
export function lastOrderDay(festival: FestivalDate, days: number): string {
  return iso(day(arriveBy(festival)) - days);
}

/** The festival whose gifts the shop's menu leads to: the one it wears, or, once nothing ordered
 * now can arrive in time for that one, the next it dresses up for already. */
export function giftFestival(look: ShopLook, today: string): ShopFestival | undefined {
  const worn = festivalFor(look, today);
  if (look !== "calendar" || !worn?.date || arriveBy(worn.date) >= today) return worn;
  const next = FESTIVAL_DATES.find((f) => leadsUp(f, today) && arriveBy(f) >= today);
  return next ? wornOn(next, today) : worn;
}

/** The festivals from this day to about a month on, the next first, each once. */
export function festivalsAhead(today: string): FestivalDate[] {
  const near = FESTIVAL_DATES.filter(
    (f) => f.to >= today && day(f.from) - day(today) <= DATED_DAYS,
  );
  return near.filter((f, i) => near.findIndex((other) => other.theme === f.theme) === i);
}

/** The address of a festival's gifts: /gifts/new-year. */
export function giftsPath(theme: FestivalTheme): string {
  return `/gifts/${theme.replaceAll("_", "-")}`;
}

/** The festival of an address, if there is one: "new-year". */
export function festivalAt(slug: string): FestivalTheme | undefined {
  return ORDER.find((theme) => giftsPath(theme) === `/gifts/${slug}`);
}

/** The looks the calendar brings from this day on, each with the first and last day it is worn. */
export function nextLooks(today: string, count: number) {
  const looks: { festival: FestivalDate; from: string; to: string }[] = [];
  for (let at = today; at <= KNOWN_TO; at = iso(day(at) + 1)) {
    const festival = festivalOn(at);
    const last = looks[looks.length - 1];
    if (festival && last?.festival === festival) last.to = at;
    else if (festival && looks.length === count) break;
    else if (festival) looks.push({ festival, from: at, to: at });
  }
  return looks;
}
