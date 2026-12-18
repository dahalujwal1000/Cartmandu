import { useTranslation } from "react-i18next";

import { SUPPORTED_LANGUAGES } from "../i18n";

/**
 * With two languages a toggle beats a select: it names the language you can switch to, in
 * that language ("नेपाली" while reading English), which is what a Nepali reader scans for,
 * and it fits beside the logo and cart on a 360px phone.
 */
export function LanguageSwitcher() {
  const { i18n } = useTranslation();
  const index = (SUPPORTED_LANGUAGES as readonly string[]).indexOf(i18n.resolvedLanguage ?? "");
  const next = SUPPORTED_LANGUAGES[(index + 1) % SUPPORTED_LANGUAGES.length];

  return (
    <button
      type="button"
      lang={next}
      onClick={() => void i18n.changeLanguage(next)}
      className="inline-flex h-11 items-center rounded-lg border border-navy-line px-3 max-[360px]:px-1.5 text-[0.95rem] font-medium text-white hover:bg-brand-800"
    >
      {/* The label is written in the target language, so it reads the same in either UI. */}
      {i18n.t(`language.${next}`, { lng: next })}
    </button>
  );
}
