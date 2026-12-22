import { useTranslation } from "react-i18next";

import { FestivalArt, themes, type Theme } from "./FestivalArt";

/** One choice per theme, each with a small picture of it: for a sale's artwork (ThemePicker) and
 * for the shop's look (admin/ShopLook). `note` is a line under a theme's name. */
export function ThemeSwatches({
  choices,
  value,
  onChange,
  group = "theme",
  note,
}: {
  choices: readonly Theme[];
  value: Theme | null;
  onChange: (theme: Theme) => void;
  /** The radio group's name, when the page has other choices in the same group. */
  group?: string;
  note?: (theme: Theme) => string | undefined;
}) {
  const { t } = useTranslation();
  return (
    <div className="grid grid-cols-2 gap-2 min-[460px]:grid-cols-3">
      {choices.map((key) => {
        const line = note?.(key);
        return (
          <label
            key={key}
            className="cursor-pointer overflow-hidden rounded-lg border border-stone-300 has-[:checked]:border-brand-800 has-[:checked]:ring-1 has-[:checked]:ring-brand-800 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2"
          >
            {/* Decoration: the radio's name is the theme's name and the line under it. */}
            <span
              aria-hidden="true"
              className="festival-scene festival-swatch block h-14"
              style={{ backgroundColor: themes[key] }}
            >
              {key === "classic" ? (
                <span className="grid h-full place-items-center font-display text-sm font-bold">
                  Cartmandu
                </span>
              ) : (
                <FestivalArt theme={key} />
              )}
            </span>
            <span className="flex min-h-9 items-start gap-1.5 px-2 py-1.5 text-[0.8125rem] font-medium">
              <input
                className="mt-px size-4 shrink-0 accent-brand-800"
                type="radio"
                name={group}
                value={key}
                checked={value === key}
                onChange={() => onChange(key)}
              />
              <span className="min-w-0">
                {t(`festival.names.${key}`)}
                {line && <span className="block text-xs font-normal text-stone-600">{line}</span>}
              </span>
            </span>
          </label>
        );
      })}
    </div>
  );
}
