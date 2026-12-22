import { useTranslation } from "react-i18next";
import { formatDate, formatDay } from "../../lib/dates";
import { FestivalMotion } from "./FestivalMotion";
import { themes, type Theme } from "./FestivalArt";
import {
  calendarCovers,
  festivalsNear,
  KNOWN_TO,
  nextFestival,
  type FestivalDate,
} from "./festivalCalendar";
import { ThemeSwatches } from "./ThemeSwatches";

/** A Kathmandu calendar day ("YYYY-MM-DD") as a date with its year, e.g. "27 Feb 2028". */
const longDay = (day: string, language: string) => formatDate(day + "T12:00:00+05:45", language);

/**
 * The festival artwork picker. Given the sale's Kathmandu days, it marks the festivals near them
 * with their date, and says so when the chosen theme's festival is not near them (DESIGN.md,
 * Festival themes). It never changes the choice by itself.
 */
export function ThemePicker({
  value,
  onChange,
  title,
  period,
}: {
  value: Theme;
  onChange: (theme: Theme) => void;
  title: string;
  /** The sale's first and last Kathmandu day, once both are known. */
  period?: { start: string; end: string };
}) {
  const { t, i18n } = useTranslation();
  const name = (theme: Theme) => t(`festival.names.${theme}`);
  const near = period ? festivalsNear(period.start, period.end) : [];
  const nearBy = new Map<Theme, FestivalDate>(near.map((f) => [f.theme, f]));
  const covered = period ? calendarCovers(period.start, period.end) : false;
  const misfit = period && covered && value !== "classic" && !nearBy.has(value);
  const next = misfit ? nextFestival(value, period.start) : undefined;
  const suggested = near[0];
  return (
    <fieldset className="min-w-0 space-y-3">
      <legend className="text-sm font-semibold">{t("festival.label")}</legend>
      <div
        className="festival-scene flex min-h-28 items-center rounded-xl p-4"
        style={{ backgroundColor: themes[value] }}
        data-theme={value}
      >
        <div className="festival-copy">
          <p className="text-xs font-medium text-orange-100">{t("festival.preview")}</p>
          <p className="mt-1 font-display text-xl font-bold">
            {title.trim() || t(`festival.names.${value}`)}
          </p>
        </div>
        <FestivalMotion theme={value} />
      </div>
      {near.length > 0 && <p className="text-sm text-stone-600">{t("festival.nearHint")}</p>}
      <ThemeSwatches
        choices={Object.keys(themes) as Theme[]}
        value={value}
        onChange={onChange}
        note={(theme) => {
          const festival = nearBy.get(theme);
          return festival && formatDay(festival.from, i18n.language);
        }}
      />
      <div aria-live="polite" className="space-y-2 empty:hidden">
        {misfit && (
          <div className="space-y-1 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <p>
              {t("festival.misfit", { theme: name(value) })}
              {next &&
                " " +
                  t("festival.next", {
                    theme: name(value),
                    date: longDay(next.from, i18n.language),
                  })}
            </p>
            {suggested && (
              <button
                type="button"
                className="min-h-11 font-semibold underline underline-offset-2 hover:no-underline"
                onClick={() => onChange(suggested.theme)}
              >
                {t("festival.use", { theme: name(suggested.theme) })}
              </button>
            )}
          </div>
        )}
        {period && !covered && (
          <p className="text-sm text-stone-600">
            {t("festival.uncovered", { date: longDay(KNOWN_TO, i18n.language) })}
          </p>
        )}
      </div>
      <p className="text-sm text-stone-600">{t("festival.hint")}</p>
    </fieldset>
  );
}
