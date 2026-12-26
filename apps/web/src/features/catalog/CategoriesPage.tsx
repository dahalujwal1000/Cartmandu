import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router-dom";

import type { Category } from "../../api/client";
import { Icon, type IconName } from "../../components/icons";
import { Box, Loading } from "../../components/Skeletons";
import { cartErrorKey } from "../cart/errors";
import { giftsPath } from "../sales/festivalCalendar";
import { giftsName } from "../sales/festivalText";
import { useGiftFestival } from "../sales/shopLook";
import { categoryName, useCategories } from "./api";

/** The frame, the same before and after the categories arrive: a rail and what is in the chosen
 * category. */
const FRAME =
  "grid grid-cols-[7.5rem_minmax(0,1fr)] items-start gap-x-3 sm:grid-cols-[14rem_minmax(0,1fr)] sm:gap-x-6";

/**
 * Every category on one screen, as in a shopping app (DESIGN.md, Phones): the main ones on the
 * left, the chosen one's parts on the right. The choice is in the address (?in=mens-fashion), so
 * Back from a category returns to the same place.
 */
export function CategoriesPage() {
  const { t, i18n } = useTranslation();
  const categories = useCategories();
  const [params] = useSearchParams();
  const all = categories.data ?? [];
  const chosen = all.find((category) => category.slug === params.get("in")) ?? all[0];

  return (
    <div className="space-y-4">
      <h1 className="text-2xl leading-tight font-bold sm:text-4xl">{t("nav.categories")}</h1>
      <Shortcuts />
      {categories.isPending ? (
        <Loading className={FRAME}>
          <Box className="h-168 rounded-xl" />
          <Box className="h-60 rounded-xl" />
        </Loading>
      ) : categories.isError ? (
        <div role="alert" className="surface space-y-3 p-5 text-stone-700">
          <p>{t(cartErrorKey(categories.error))}</p>
          <button type="button" onClick={() => void categories.refetch()} className="btn-secondary">
            {t("catalog.retry")}
          </button>
        </div>
      ) : (
        chosen && (
          <div className={FRAME}>
            <nav aria-label={t("nav.allCategories")}>
              <ul className="surface divide-y divide-stone-200 overflow-hidden">
                {all.map((category) => (
                  <li key={category.slug}>
                    <Link
                      to={`?in=${category.slug}`}
                      replace
                      preventScrollReset
                      aria-current={category === chosen ? "true" : undefined}
                      className="press flex min-h-13 items-center border-l-4 border-transparent py-2 pr-2 pl-2.5 text-sm leading-tight font-medium wrap-anywhere hover:bg-stone-50 focus-visible:-outline-offset-2 active:bg-stone-200 aria-[current]:border-brand-700 aria-[current]:bg-brand-50 aria-[current]:font-bold aria-[current]:text-brand-800"
                    >
                      {categoryName(category, i18n.language)}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
            <Parts category={chosen} />
          </div>
        )
      )}
    </div>
  );
}

/** What is in the chosen category. It stays on the screen while the rail scrolls by. */
function Parts({ category }: { category: Category }) {
  const { t, i18n } = useTranslation();
  const name = categoryName(category, i18n.language);
  const row =
    "press flex min-h-13 items-center justify-between gap-2 px-4 py-2 hover:bg-stone-50 focus-visible:-outline-offset-2 active:bg-stone-200";
  const chevron = <Icon name="chevron" className="size-4 shrink-0 text-stone-500" />;
  return (
    <section
      aria-labelledby="chosen-category"
      className="surface sticky top-[calc(var(--browse-header-height,4rem)+0.75rem)] max-h-[calc(100svh-var(--browse-header-height,4rem)-var(--covered,0px)-1.5rem)] overflow-y-auto overscroll-contain"
    >
      <h2 id="chosen-category" className="px-4 pt-3 pb-1 text-lg leading-tight font-bold">
        {name}
      </h2>
      <ul className="divide-y divide-stone-200">
        <li>
          <Link to={`/c/${category.slug}`} className={`${row} font-semibold text-brand-700`}>
            {t("categoryPage.everything", { name })}
            {chevron}
          </Link>
        </li>
        {category.children?.map((child) => (
          <li key={child.slug}>
            <Link to={`/c/${child.slug}`} className={`${row} font-medium`}>
              {categoryName(child, i18n.language)}
              {chevron}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Shortcuts() {
  const { t } = useTranslation();
  const gifts = useGiftFestival();
  const shortcut = (to: string, icon: IconName, text: string, label?: string) => (
    <li>
      <Link to={to} aria-label={label} className="chip max-sm:px-3">
        <Icon name={icon} className="size-4 text-brass-700" />
        {text}
      </Link>
    </li>
  );
  return (
    <ul aria-label={t("account.shortcuts")} className="flex flex-wrap gap-2">
      {shortcut("/products", "layers", t("catalog.allProducts"))}
      {shortcut("/deals", "tag", t("nav.deals"))}
      {gifts &&
        shortcut(
          giftsPath(gifts.theme),
          "gift",
          t("festival.gifts.short"),
          giftsName(gifts.theme, t),
        )}
    </ul>
  );
}
