import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Icon } from "../../components/icons";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { categoryName, useCategories } from "../catalog/api";
import { giftsPath } from "../sales/festivalCalendar";
import { giftsName } from "../sales/festivalText";
import { useGiftFestival } from "../sales/shopLook";

/** Women, men and children have tiles with photos right below (ShopFor). */
const SHORTCUTS = [
  ["electronic-devices", "home.tech"],
  ["groceries-pets", "home.groceries"],
  ["home-lifestyle", "home.living"],
] as const;

const shortcut =
  "flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-lg px-1 text-center text-xs leading-tight font-medium text-brand-900 hover:bg-stone-50";

export function CategoryTiles() {
  const { t, i18n } = useTranslation();
  const categories = useCategories();
  const gifts = useGiftFestival();
  const phone = useMediaQuery("(width < 64rem)", false);
  if (phone) {
    const choices = categories.data ?? [];
    return (
      <nav
        aria-label={t("home.tilesLabel")}
        className="flex rounded-xl border border-stone-200 bg-white p-1"
      >
        {gifts && (
          <Link
            to={giftsPath(gifts.theme)}
            className={shortcut}
            aria-label={giftsName(gifts.theme, t)}
          >
            <Icon name="gift" className="size-5 text-brass-700" />
            {t("festival.gifts.short")}
          </Link>
        )}
        <Link to="/deals" className={shortcut}>
          <Icon name="tag" className="size-5 text-brass-700" />
          {t("nav.deals")}
        </Link>
        {SHORTCUTS.map(([slug, key]) => {
          const category = choices.find((c) => c.slug === slug);
          if (!category) return null;
          return (
            <Link
              key={slug}
              to={`/c/${slug}`}
              className={shortcut}
              aria-label={t(key) + " · " + categoryName(category, i18n.language)}
            >
              <TileIcon name={slug} />
              {t(key)}
            </Link>
          );
        })}
        <Link to="/categories" className={shortcut} aria-label={t("nav.allCategories")}>
          <Icon name="layers" className="size-5" />
          {t("catalog.all")}
        </Link>
      </nav>
    );
  }

  const tiles = Object.keys(ICONS).flatMap((slug) => {
    const cat = categories.data?.find((c) => c.slug === slug);
    return cat ? [{ slug, name: categoryName(cat, i18n.language) }] : [];
  });
  if (!categories.isPending && !tiles.length) return null;
  return (
    <nav
      aria-label={t("home.tilesLabel")}
      className="rounded-xl border border-stone-200 bg-white p-1 lg:p-1.5"
    >
      {categories.isPending ? (
        <div aria-busy="true" className="h-[76px] animate-pulse rounded-lg bg-stone-100">
          <span className="sr-only">{t("common.loading")}</span>
        </div>
      ) : (
        <ul className="grid grid-cols-8 gap-0.5">
          {tiles.map((tile) => (
            <li key={tile.slug} className="min-w-0">
              <Link
                to={`/c/${tile.slug}`}
                className="flex flex-col items-center gap-1 rounded-lg py-3 text-center text-sm leading-tight font-medium wrap-anywhere text-stone-900 hover:bg-stone-50"
              >
                <span aria-hidden="true" className="grid size-7 place-items-center text-brand-900">
                  <TileIcon name={tile.slug} />
                </span>
                {tile.name}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </nav>
  );
}

const ICONS: Record<string, ReactNode> = {
  "electronic-devices": (
    <>
      <rect x="7" y="2" width="10" height="20" rx="2" />
      <path d="M11 18h2" />
    </>
  ),
  "babies-toys": (
    <>
      <path d="M2 5h2.5l1.6 4.9A6 6 0 0 0 11.8 14h2.7a5.5 5.5 0 0 0 0-11H14v6M6 9h14" />
      <path d="m9 17 1-3m6 0 1 3" />
      <circle cx="8" cy="19" r="2" />
      <circle cx="18" cy="19" r="2" />
    </>
  ),
  "groceries-pets": (
    <>
      <path d="m5 11 4-7m10 7-4-7" />
      <path d="M2 11h20l-2 9H4z" />
      <path d="M9 15v2m6-2v2" />
    </>
  ),
  "home-lifestyle": (
    <>
      <path d="M4 10h16v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z" />
      <path d="M2 10h20M9 6c0-1 1-2 1-3m4 3c0-1 1-2 1-3" />
    </>
  ),
  "health-beauty": (
    <>
      <path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" />
      <path d="M19 16v4m-2-2h4" />
    </>
  ),
  "sports-outdoor": <path d="m3 20 6-10 4 6 3-4 5 8z" />,
  "books-stationery": (
    <>
      <path d="M4 5a2 2 0 0 1 2-2h12v16H6a2 2 0 0 0-2 2z" />
      <path d="M4 21a2 2 0 0 1 2-2h12v2" />
    </>
  ),
  "nepali-handicrafts": (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="8" cy="10" r="1.2" />
      <circle cx="12" cy="7.5" r="1.2" />
      <circle cx="16" cy="10" r="1.2" />
      <path d="M12 21a3 3 0 0 0 0-6 2 2 0 0 1 0-4" />
    </>
  ),
};

function TileIcon({ name }: { name: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-5 lg:size-6"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ICONS[name]}
    </svg>
  );
}
