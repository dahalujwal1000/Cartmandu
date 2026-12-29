import i18n from "i18next";

/** The server knows a district by its English name. A text with {{district}} says it like this by
 *  itself (`i18n/index.ts`); the names come with the Nepali texts. */
export function districtName(name: string, language: string): string {
  const local: unknown = i18n.getResource(language, "translation", `districts.${name}`);
  return typeof local === "string" ? local : name;
}
