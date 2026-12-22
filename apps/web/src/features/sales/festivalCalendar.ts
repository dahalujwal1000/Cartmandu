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
  { theme: "losar", from: "2026-12-30", to: "2026-12-30" }, // Tamu Lhosar
  { theme: "new_year", from: "2027-01-01", to: "2027-01-01" },
  { theme: "losar", from: "2027-02-07", to: "2027-02-07" }, // Sonam Lhosar
  { theme: "losar", from: "2027-03-09", to: "2027-03-09" }, // Gyalpo Lhosar
  { theme: "eid", from: "2027-03-09", to: "2027-03-10" }, // Eid al-Fitr, estimated
  { theme: "holi", from: "2027-03-21", to: "2027-03-22" }, // hills, then Terai
  { theme: "nepali_new_year", from: "2027-04-14", to: "2027-04-14" }, // 2084 BS
  { theme: "eid", from: "2027-05-16", to: "2027-05-17" }, // Eid al-Adha, estimated
  // Estimated from here on.
  { theme: "teej", from: "2027-09-03", to: "2027-09-03" }, // Haritalika Teej
  { theme: "dashain", from: "2027-09-30", to: "2027-10-12", needed: "2027-10-10" }, // Tika
  { theme: "tihar", from: "2027-10-29", to: "2027-11-02" },
  { theme: "chhath", from: "2027-11-04", to: "2027-11-04" },
  { theme: "christmas", from: "2027-12-25", to: "2027-12-25" },
  { theme: "losar", from: "2027-12-30", to: "2027-12-30" }, // Tamu Lhosar
  { theme: "new_year", from: "2028-01-01", to: "2028-01-01" },
  { theme: "losar", from: "2028-01-27", to: "2028-01-27" }, // Sonam Lhosar
  { theme: "losar", from: "2028-02-26", to: "2028-02-27" }, // Gyalpo Lhosar
  { theme: "eid", from: "2028-02-27", to: "2028-02-28" }, // Eid al-Fitr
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

/** The festival whose look the calendar gives the shop on this Kathmandu day: from two weeks
 * before it until its last day. When two are near, the one that starts first. */
export function festivalOn(today: string): FestivalDate | undefined {
  return FESTIVAL_DATES.find((f) => day(f.from) - LOOK_LEAD_DAYS <= day(today) && today <= f.to);
}

export interface ShopFestival {
  theme: FestivalTheme;
  /** When it is, if the calendar knows and it is near. */
  date?: FestivalDate;
}

/** The festival the shop wears on this day, if any: the admin's own choice, or the calendar's. */
export function festivalFor(look: ShopLook, today: string): ShopFestival | undefined {
  if (look === "classic") return undefined;
  if (look === "calendar") {
    const date = festivalOn(today);
    return date && { theme: date.theme, date };
  }
  const next = nextFestival(look, today);
  const near = next && day(next.from) - day(today) <= DATED_DAYS;
  return { theme: look, date: near ? next : undefined };
}

/** The day by which shopping for a festival should have arrived: the day before it is needed. */
export function arriveBy(festival: FestivalDate): string {
  return iso(day(festival.needed ?? festival.from) - 1);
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
