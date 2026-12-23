import { useTranslation } from "react-i18next";

import { SUPPORTED_LANGUAGES, switchLanguage } from "../i18n";

export function LanguageSwitcher() {
  const { i18n } = useTranslation();
  const current = i18n.resolvedLanguage === "ne" ? "ne" : "en";
  const index = SUPPORTED_LANGUAGES.indexOf(current);
  const next = SUPPORTED_LANGUAGES[(index + 1) % SUPPORTED_LANGUAGES.length]!;

  // Said in the language it leads to, whose words are not here yet.
  const label = i18n.t(`language.switchTo.${next}`);
  const code = current.toUpperCase();

  return (
    <button
      type="button"
      lang={next}
      aria-label={code + ", " + label}
      title={label}
      onClick={() => void switchLanguage(next)}
      className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-sm font-semibold text-white press-navy lg:border lg:border-navy-line"
    >
      {code}
    </button>
  );
}
