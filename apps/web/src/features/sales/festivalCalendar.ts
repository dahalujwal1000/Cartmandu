import type { Theme } from "./FestivalArt";

export type FestivalTheme = Exclude<Theme, "classic">;

/** One festival on Kathmandu calendar days, `from` to `to` inclusive ("YYYY-MM-DD"). */
export interface FestivalDate {
  theme: FestivalTheme;
  from: string;
  to: string;
}

/**
 * When each festival theme's festival falls, so the sale form can suggest a theme from the sale's
 * dates and say when a chosen theme does not fit them (DESIGN.md, Festival themes).
 *
 * Official: Government of Nepal, Ministry of Home Affairs, public holidays for 2083 BS
 * (14 April 2026 to 13 April 2027, notice of 2082/11/18), as listed at
 * https://pradhanlaw.com/publications/list-of-public-holidays-2083-202627.
 * Estimated: later dates follow published panchang and almanac estimates, and every Eid date
 * depends on the moon being sighted, so each spans two days. Replace them with the 2084 BS
 * list when the ministry publishes it, and extend the table before April 2028.
 */
export const FESTIVAL_DATES: readonly FestivalDate[] = [
  { theme: "dashain", from: "2026-10-11", to: "2026-10-23" }, // Ghatasthapana; holiday 17-23 Oct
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
  { theme: "dashain", from: "2027-09-30", to: "2027-10-12" },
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
