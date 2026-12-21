import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "../../components/icons";
import { categoryName, useCategories } from "../catalog/api";
import { forgetSearches, recentSearches } from "./recentSearches";

interface Props {
  search: (query: string) => void;
  go: (href: string) => void;
}

/** An empty search is a useful starting point, even on a first visit. */
export function SearchStart({ search, go }: Props) {
  const { t, i18n } = useTranslation();
  const [recent, setRecent] = useState(recentSearches);
  const { data: categories } = useCategories();
  const row =
    "flex w-full min-h-12 items-center gap-3 border-b border-stone-100 py-2 text-left text-base hover:bg-stone-50";
  return (
    <div className="px-4 pb-6">
      {recent.length > 0 && (
        <section className="pt-2">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">{t("search.recent")}</h2>
            <button
              type="button"
              aria-label={t("search.clearRecent")}
              className="min-h-11 min-w-11 text-sm font-semibold text-brand-700"
              onClick={() => {
                forgetSearches();
                setRecent([]);
              }}
            >
              {t("catalog.clear")}
            </button>
          </div>
          {recent.map((query) => (
            <button type="button" key={query} onClick={() => search(query)} className={row}>
              <Icon name="clock" className="size-5 text-stone-500" />
              <span className="min-w-0 flex-1 truncate">{query}</span>
              <Icon name="arrow" className="size-4 text-stone-500" />
            </button>
          ))}
        </section>
      )}
      <section className="pt-5">
        <h2 className="mb-1 text-lg font-semibold">{t("home.tilesLabel")}</h2>
        <button type="button" onClick={() => go("/products")} className={row}>
          <Icon name="layers" />
          {t("catalog.allProducts")}
        </button>
        {categories?.map((category) => (
          <button
            key={category.slug}
            type="button"
            className={row}
            onClick={() => go("/c/" + category.slug)}
          >
            {categoryName(category, i18n.language)}
            <Icon name="chevron" className="ml-auto size-4 text-stone-500" />
          </button>
        ))}
      </section>
    </div>
  );
}
