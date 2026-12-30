import { useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router-dom";

import type { Category } from "../../api/client";
import { Icon } from "../../components/icons";
import { Box, Loading } from "../../components/Skeletons";
import { cartErrorKey } from "../cart/errors";
import { giftsPath } from "../sales/festivalCalendar";
import { giftsName } from "../sales/festivalText";
import { useGiftFestival } from "../sales/shopLook";
import { CRAFTS } from "../storefront/HomeHero";
import { categoryName, useCategories } from "./api";
import { CategoryIcon, railName } from "./categoryLook";
import { CategoryShelf, DealShelf, EverythingShelf, TILES } from "./CategoryShelves";

/** The frame, the same before and after the categories arrive. On a phone it reaches from edge to
 * edge and up to the header, as in the app. */
const FRAME =
  "grid grid-cols-[minmax(5.25rem,25%)_minmax(0,1fr)] bg-white max-sm:-mx-4 max-sm:-mt-4 max-sm:-mb-12 sm:grid-cols-[8.5rem_minmax(0,1fr)] sm:overflow-clip sm:rounded-xl sm:border sm:border-stone-200 lg:grid-cols-[15rem_minmax(0,1fr)]";

/** The rail scrolls by itself and stays on the screen, so that the next category is one tap away.
 * At its end the page scrolls on, which brings the last entry above the tabs. */
const RAIL =
  "sticky top-[var(--browse-header-height,4.25rem)] max-h-[calc(100dvh-var(--browse-header-height,4.25rem)-var(--covered,0px))] overflow-y-auto";

const ENTRY =
  "press flex min-h-17 flex-col items-center justify-center gap-1 border-l-4 border-transparent py-2.5 pr-2 pl-1 text-center text-xs leading-4 text-stone-600 hover:bg-stone-100 focus-visible:-outline-offset-2 active:bg-stone-200 aria-[current]:border-brand-700 aria-[current]:bg-white aria-[current]:font-semibold aria-[current]:text-brand-700 lg:min-h-11 lg:flex-row lg:justify-start lg:gap-3 lg:py-1.5 lg:pl-4 lg:text-left lg:text-sm";

/** What the address asks for: ?in=mens-fashion, ?show=deals or ?show=everything. */
type Choice = "deals" | "everything" | Category | undefined;

function choice(params: URLSearchParams, categories: Category[]): Choice {
  const show = params.get("show");
  if (show === "deals" || show === "everything") return show;
  return categories.find(({ slug }) => slug === params.get("in")) ?? categories[0];
}

/**
 * Every category on one page, as in a shopping app (DESIGN.md, Phones). The choice is in the
 * address, so Back from a category returns to the same place.
 */
export function CategoriesPage() {
  const { t } = useTranslation();
  const categories = useCategories();
  const [params] = useSearchParams();
  const all = craftsFirst(categories.data ?? []);
  const chosen = choice(params, all);

  return (
    <div className="space-y-4">
      <h1 className="text-3xl leading-tight font-bold max-sm:sr-only sm:text-4xl">
        {t("nav.categories")}
      </h1>
      {categories.isPending ? (
        <Waiting />
      ) : categories.isError ? (
        <div role="alert" className="surface space-y-3 p-5 text-stone-700">
          <p>{t(cartErrorKey(categories.error))}</p>
          <button type="button" onClick={() => void categories.refetch()} className="btn-secondary">
            {t("catalog.retry")}
          </button>
        </div>
      ) : (
        <div className={FRAME}>
          <Rail categories={all} chosen={chosen} />
          {chosen === "deals" ? (
            <DealShelf />
          ) : chosen === "everything" ? (
            <EverythingShelf />
          ) : (
            chosen && <CategoryShelf key={chosen.slug} category={chosen} />
          )}
        </div>
      )}
    </div>
  );
}

/** What is made in Nepal comes first, the others as the shop sorts them. */
function craftsFirst(categories: Category[]): Category[] {
  const isCrafts = ({ slug }: Category) => slug === CRAFTS;
  return [...categories.filter(isCrafts), ...categories.filter((each) => !isCrafts(each))];
}

function Rail({ categories, chosen }: { categories: Category[]; chosen: Choice }) {
  const { t, i18n } = useTranslation();
  const gifts = useGiftFestival();
  const box = useRef<HTMLUListElement>(null);
  const icon = "size-6 shrink-0 lg:size-5";
  const entry = (to: string, on: boolean) => ({
    to,
    replace: true,
    onClick: () => window.scrollY > 0 && window.scrollTo(0, 0),
    "aria-current": on ? ("true" as const) : undefined,
    className: ENTRY,
  });
  // An address or Back may choose a category that is further down in the rail.
  useLayoutEffect(() => showChosen(box.current), [chosen]);

  return (
    <nav
      aria-label={t("nav.allCategories")}
      className="bg-stone-50 lg:border-r lg:border-stone-200"
    >
      <ul ref={box} className={RAIL}>
        <li>
          <Link {...entry("?show=deals", chosen === "deals")}>
            <Icon name="tag" className={icon} />
            {t("nav.deals")}
          </Link>
        </li>
        {gifts && (
          <li>
            <Link
              to={giftsPath(gifts.theme)}
              aria-label={giftsName(gifts.theme, t)}
              className={ENTRY}
            >
              <Icon name="gift" className={icon} />
              {t("festival.gifts.short")}
            </Link>
          </li>
        )}
        {categories.map((category) => (
          <li key={category.slug}>
            <Link {...entry(`?in=${category.slug}`, category === chosen)}>
              <CategoryIcon slug={category.slug} main={category.slug} className={icon} />
              {railName(categoryName(category, i18n.language))}
            </Link>
          </li>
        ))}
        <li>
          <Link {...entry("?show=everything", chosen === "everything")}>
            <Icon name="layers" className={icon} />
            {t("catalog.allProducts")}
          </Link>
        </li>
      </ul>
    </nav>
  );
}

/** Scrolls the rail alone: scrollIntoView would move the page too. */
function showChosen(rail: HTMLElement | null) {
  const entry = rail?.querySelector("[aria-current]")?.getBoundingClientRect();
  if (!rail || !entry) return;
  const { top, bottom, height } = rail.getBoundingClientRect();
  if (entry.top < top || entry.bottom > bottom) {
    rail.scrollTop += entry.top - top - (height - entry.height) / 2;
  }
}

function Waiting() {
  return (
    <Loading className={FRAME}>
      <div className="space-y-3 bg-stone-50 px-3 py-3 lg:px-4">
        {Array.from({ length: 8 }, (_, i) => (
          <Box key={i} className="h-14 rounded-lg lg:h-8" />
        ))}
      </div>
      <div className="min-h-svh space-y-3 p-3 sm:p-6">
        <Box className="h-7 w-40 max-w-full rounded" />
        <div className={TILES}>
          {Array.from({ length: 6 }, (_, i) => (
            <Box key={i} className="h-28 rounded-xl" />
          ))}
        </div>
      </div>
    </Loading>
  );
}
