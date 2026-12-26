import { useTranslation } from "react-i18next";

import { SUPPORTED_LANGUAGES, switchLanguage } from "../i18n";
import { Icon } from "./icons";

function useOtherLanguage() {
  const { i18n } = useTranslation();
  const current = i18n.resolvedLanguage === "ne" ? "ne" : "en";
  const index = SUPPORTED_LANGUAGES.indexOf(current);
  const next = SUPPORTED_LANGUAGES[(index + 1) % SUPPORTED_LANGUAGES.length]!;
  // Said in the language it leads to, whose words are not here yet.
  return { current, next, label: i18n.t(`language.switchTo.${next}`) };
}

/** The header's button: the code of the language you read. */
export function LanguageSwitcher() {
  const { current, next, label } = useOtherLanguage();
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

/** The footer's, in words: on a phone some pages have no room for the button in the header. Nepali
 * words stand in the device's own font: ours would be 34 KB on every English page, for two words. */
export function LanguageLink({ className = "" }: { className?: string }) {
  const { next, label } = useOtherLanguage();
  return (
    <button
      type="button"
      lang={next}
      onClick={() => void switchLanguage(next)}
      className={`inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-brand-800 underline-offset-4 hover:underline ${next === "ne" ? "[font-family:system-ui,sans-serif]" : ""} ${className}`}
    >
      <Icon name="globe" className="size-5" />
      {label}
    </button>
  );
}
