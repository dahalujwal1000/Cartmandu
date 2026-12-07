import { useTranslation } from "react-i18next";

import { SUPPORTED_LANGUAGES } from "../i18n";

export function LanguageSwitcher() {
  const { t, i18n } = useTranslation();

  return (
    <label className="flex items-center text-sm">
      {/* aria-label: a wrapping label would also read out every option as the name. */}
      <select
        aria-label={t("language.label")}
        className="h-9 rounded-md border border-stone-300 bg-white px-1.5 text-sm text-stone-700 hover:border-stone-400 sm:px-2"
        value={i18n.resolvedLanguage}
        onChange={(event) => void i18n.changeLanguage(event.target.value)}
      >
        {SUPPORTED_LANGUAGES.map((lng) => (
          <option key={lng} value={lng}>
            {t(`language.${lng}`)}
          </option>
        ))}
      </select>
    </label>
  );
}
