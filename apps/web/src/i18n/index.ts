import i18n, { type BackendModule, type FormatterModule } from "i18next";
import { initReactI18next } from "react-i18next";

import { districtName } from "../lib/districtName";
import { loadAfresh } from "../lib/loadAfresh";
import { formatNumber } from "../lib/money";
import en from "./en.json";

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

/** Writes every number in a text in the reader's own digits, and every {{district}} in their
 *  language. Other text (a name, an order number, an amount that is already formatted) stays. */
const inTheirWords: FormatterModule = {
  type: "formatter",
  init: () => undefined,
  add: () => undefined,
  addCached: () => undefined,
  format: (value: unknown, _format, lng, options) => {
    if (typeof value === "number") return formatNumber(value, lng);
    if (options?.interpolationkey === "district" && lng) return districtName(String(value), lng);
    return value as string;
  },
};

/** The texts of the seller, admin and rider panels, in files of their own (`*.panels.json`). */
const PANELS = "panels";

/** Everything but the shop's English, which comes with the app and stands in for a missing text. */
const FILES: Record<string, () => Promise<{ default: object }>> = {
  "ne/translation": async () => {
    const [words, names] = await Promise.all([
      import("./ne.json"),
      import("./districtNames.ne.json"),
    ]);
    return { default: { ...words.default, districts: names.default } };
  },
  "en/panels": () => import("./en.panels.json"),
  "ne/panels": () => import("./ne.panels.json"),
};

/** Fetches a file when it is needed. `changeLanguage` waits for it, so the page changes in one go. */
const files: BackendModule = {
  type: "backend",
  init: () => undefined,
  read: (language, part, done) => {
    FILES[`${language}/${part}`]!().then(
      (words) => done(null, words.default),
      (error: Error) => done(error, false), // no retry: English stays readable
    );
  },
};

/** The words for the first page are here. Never fails: without Nepali there is English. */
export const wordsReady: Promise<unknown> = i18n
  .use(initReactI18next)
  .use(inTheirWords)
  .use(files)
  .init({
    resources: { en: { translation: en } },
    partialBundledLanguages: true,
    lng: language,
    fallbackLng: "en",
    fallbackNS: PANELS,
    react: { useSuspense: false },
    interpolation: {
      escapeValue: false, // React already escapes output
      alwaysFormat: true, // all go through `inTheirWords`, without `{{count, number}}`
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

/** Changes the language of the site. Without its texts the site stays English in full, because
 *  prices and dates follow the language too. */
export async function switchLanguage(next: Language): Promise<void> {
  await i18n.changeLanguage(next);
  if (i18n.hasResourceBundle(next, "translation") || loadAfresh()) return;
  await i18n.changeLanguage("en");
}

/** Adds the panels' texts, in the reader's language and in English. Panels wait for them. */
export async function loadPanelWords(): Promise<void> {
  await i18n.loadNamespaces(PANELS);
  if (!i18n.hasResourceBundle("en", PANELS)) throw new Error("The panels' words did not arrive");
}

export default i18n;
