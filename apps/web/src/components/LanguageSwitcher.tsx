import { useTranslation } from "react-i18next";

import { SUPPORTED_LANGUAGES } from "../i18n";

export function LanguageSwitcher() {
  const { i18n } = useTranslation();
  const current = i18n.resolvedLanguage === "ne" ? "ne" : "en";
  const index = SUPPORTED_LANGUAGES.indexOf(current);
  const next = SUPPORTED_LANGUAGES[(index + 1) % SUPPORTED_LANGUAGES.length];

  const label = i18n.t("language.switchTo", { lng: next });
  const code = current.toUpperCase();

  return (
    <button
      type="button"
      lang={next}
      aria-label={code + ", " + label}
      title={label}
      onClick={() => void i18n.changeLanguage(next)}
      className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-sm font-semibold text-white hover:bg-brand-800 lg:border lg:border-navy-line"
    >
      {code}
    </button>
  );
}
