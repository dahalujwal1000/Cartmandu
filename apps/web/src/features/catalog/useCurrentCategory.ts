import { useMatch, useSearchParams } from "react-router-dom";

import { findCategory, useCategories } from "./api";

/** The main category the shopper is in: on its own page, on a subcategory's page, or on the
 * product list filtered to either. */
export function useCurrentCategory() {
  const page = useMatch("/c/:slug");
  const list = useMatch("/products");
  const [params] = useSearchParams();
  const { data } = useCategories();
  const slug = page?.params.slug ?? (list && params.get("category"));
  return slug ? findCategory(data ?? [], slug)?.top : undefined;
}
