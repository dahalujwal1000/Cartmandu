import i18n, { type FormatterModule } from "i18next";
import { initReactI18next } from "react-i18next";

import { formatNumber } from "../lib/money";
import en from "./en.json";
import ne from "./ne.json";

export const SUPPORTED_LANGUAGES = ["en", "ne"] as const;
export type Language = (typeof SUPPORTED_LANGUAGES)[number];

const STORAGE_KEY = "tcn.language";

function initialLanguage(): Language {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === "en" || saved === "ne") return saved;
  } catch {
    // Storage can be unavailable (private mode); fall back to English.
  }
  return "en";
}

// The initial language can resolve before the change listener is registered.
const language = initialLanguage();
document.documentElement.lang = language;

/** Writes every number in a text in the reader's own digits. Text (a name, an order number, an
 *  amount that is already formatted) stays as it is. */
const digits: FormatterModule = {
  type: "formatter",
  init: () => undefined,
  add: () => undefined,
  addCached: () => undefined,
  format: (value: unknown, _format, lng) =>
    typeof value === "number" ? formatNumber(value, lng) : (value as string),
};

void i18n
  .use(initReactI18next)
  .use(digits)
  .init({
    resources: { en: { translation: en }, ne: { translation: ne } },
    lng: language,
    fallbackLng: "en",
    interpolation: {
      escapeValue: false, // React already escapes output
      alwaysFormat: true, // numbers go through `digits` without `{{count, number}}`
    },
  });

i18n.on("languageChanged", (lng) => {
  document.documentElement.lang = lng;
  try {
    window.localStorage.setItem(STORAGE_KEY, lng);
  } catch {
    // Ignore: the choice just won't persist.
  }
});

export default i18n;
