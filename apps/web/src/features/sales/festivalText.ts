import type { TFunction } from "i18next";

import { formatDay } from "../../lib/dates";
import type { FestivalTheme, ShopFestival } from "./festivalCalendar";

/** The line under a festival's greeting: when it is, "It's on Fri 25 Dec." The greeting names it. */
export function festivalWhen(
  { theme, date }: ShopFestival,
  today: string,
  t: TFunction,
  language: string,
): string {
  const say = (key: string, day?: string) =>
    t(`festival.when.${key}`, { date: day && formatDay(day, language) });
  if (!date) return say("any");
  // The moon decides, and it is only seen the evening before.
  if (theme === "eid") return say("expected", date.from);
  if (today < date.from) return say(date.from === date.to ? "on" : "begins", date.from);
  return date.from === date.to ? say("today") : say("until", date.to);
}

/** What a festival's gifts are called: "Dashain gifts". Christmas and New Year are one season, so
 * the name in the menu does not change in the middle of it. */
export function giftsName(theme: FestivalTheme, t: TFunction): string {
  if (theme === "christmas" || theme === "new_year") return t("festival.gifts.season");
  return t("festival.gifts.name", { festival: t(`festival.names.${theme}`) });
}
