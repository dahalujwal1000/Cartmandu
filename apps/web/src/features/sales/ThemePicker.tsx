import { useTranslation } from "react-i18next";
import { FestivalMotion } from "./FestivalMotion";
import { FestivalArt, themes, type Theme } from "./FestivalArt";

export function ThemePicker({
  value,
  onChange,
  title,
}: {
  value: Theme;
  onChange: (theme: Theme) => void;
  title: string;
}) {
  const { t } = useTranslation();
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
      <div className="grid grid-cols-2 gap-2 min-[460px]:grid-cols-3">
        {(Object.keys(themes) as Theme[]).map((key) => (
          <label
            key={key}
            className="cursor-pointer overflow-hidden rounded-lg border border-stone-300 has-[:checked]:border-brand-800 has-[:checked]:ring-1 has-[:checked]:ring-brand-800 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2"
          >
            <span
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
            <span className="flex min-h-9 items-center gap-1.5 px-2 py-1 text-[0.8125rem] font-medium">
              <input
                className="size-4 shrink-0 accent-brand-800"
                type="radio"
                name="theme"
                value={key}
                checked={value === key}
                onChange={() => onChange(key)}
              />
              {t(`festival.names.${key}`)}
            </span>
          </label>
        ))}
      </div>
      <p className="text-sm text-stone-600">{t("festival.hint")}</p>
    </fieldset>
  );
}
