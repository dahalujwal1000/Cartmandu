import type { ComponentType } from "react";

import i18n, { loadPanelWords } from "../i18n";
import { lazyPages } from "./lazyPages";

/** Pages that are not in the first download: each group comes when one of its pages is opened. */
export const categories = lazyPages(() => import("../features/catalog/CategoriesPage"));
export const gifts = lazyPages(() => import("../features/storefront/GiftPage"));
export const buying = lazyPages(() => import("../features/checkout/pages"));
export const mine = lazyPages(() => import("../features/account/pages"));
export const papers = lazyPages(() => import("../features/documents/PrintableDocs"));
export const site = lazyPages(() => import("../features/site/pages"));
export const seller = panel(() => import("../features/seller/pages"));
export const rider = panel(() => import("../features/rider/pages"));
export const admin = panel(async () => {
  // A sale has a name in each language, so its form needs the Nepali words on an English page too.
  const [pages] = await Promise.all([import("../features/admin/pages"), i18n.loadLanguages("ne")]);
  return pages;
});

/** A group of pages with texts that shoppers never download. */
function panel<Name extends string>(load: () => Promise<Record<Name, ComponentType>>) {
  return lazyPages(async () => (await Promise.all([load(), loadPanelWords()]))[0]);
}

/** By then the photos of the first page are here, also on a slow connection. */
const PHOTOS_TIME_MS = 5000;

/** What a shopper is likely to open next (categories, sign-in, orders, checkout), fetched when the first page
 * is done, so that it opens at once. Not for people who asked their browser to save data. */
export function fetchNextPages(): void {
  const { connection } = navigator as { connection?: { saveData?: boolean } };
  if (connection?.saveData) return;
  const whenIdle = window.requestIdleCallback ?? window.setTimeout;
  // A page whose fetch fails here is asked for again when somebody opens it.
  const fetch = () => void Promise.allSettled([categories.fetch(), mine.fetch(), buying.fetch()]);
  window.setTimeout(() => whenIdle(fetch), PHOTOS_TIME_MS);
}
