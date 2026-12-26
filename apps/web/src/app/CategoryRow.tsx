import { useTranslation } from "react-i18next";
import { Link, NavLink } from "react-router-dom";

import { Icon } from "../components/icons";
import { categoryName, useCategories } from "../features/catalog/api";
import { CategoryMenu } from "../features/catalog/CategoryMenu";
import { useCurrentCategory } from "../features/catalog/useCurrentCategory";
import { giftsPath } from "../features/sales/festivalCalendar";
import { giftsName } from "../features/sales/festivalText";
import { useGiftFestival } from "../features/sales/shopLook";

const NAV_CATEGORIES = [
  "electronic-devices",
  "womens-fashion",
  "mens-fashion",
  "groceries-pets",
  "home-lifestyle",
  "health-beauty",
];

/** Letters in a festival's link from which it takes the room of two categories. */
const LONG_LABEL = 16;

/** The header's second row on a computer (DESIGN.md 3.2): main categories, then orders and selling on
 * the right. */
export function CategoryRow({ signedBuyer }: { signedBuyer: boolean }) {
  const { t, i18n } = useTranslation();
  const categories = useCategories();
  const current = useCurrentCategory();
  const gifts = useGiftFestival();
  const giftsLabel = gifts && giftsName(gifts.theme, t);
  // The festival's link takes the place of the last categories, which are in the menu too.
  const room = NAV_CATEGORIES.length - (!giftsLabel ? 0 : giftsLabel.length > LONG_LABEL ? 2 : 1);
  const main = NAV_CATEGORIES.flatMap((slug) => {
    const cat = categories.data?.find((c) => c.slug === slug);
    return cat ? [cat] : [];
  });
  // The category you are in always has a place here, even one that is otherwise only in the menu.
  const shown = current && !main.slice(0, room).includes(current) ? [current, ...main] : main;
  // Where you are gets a gold bar as well as gold text, because Deals is always gold.
  const link =
    "inline-flex min-h-11 items-center border-y-2 border-transparent whitespace-nowrap hover:text-white hover:underline focus-visible:-outline-offset-1 focus-visible:outline-brass-300 aria-[current]:border-b-brass-400 aria-[current]:text-brass-200";
  return (
    <nav
      aria-label={t("nav.categories")}
      className="border-t border-navy-line/60 bg-brand-900 text-sm text-brand-100 print:hidden"
    >
      <ul className="mx-auto flex max-w-(--page) items-center gap-x-4 px-4 sm:px-6">
        <li>
          <CategoryMenu className={`${link} gap-1.5 font-semibold text-white`}>
            <Icon name="menu" className="size-4" />
            {t("nav.allCategories")}
          </CategoryMenu>
        </li>
        <li>
          <NavLink to="/deals" className={`${link} font-semibold text-brass-200`}>
            {t("nav.deals")}
          </NavLink>
        </li>
        {gifts && (
          <li>
            <NavLink to={giftsPath(gifts.theme)} className={`${link} font-semibold text-brass-200`}>
              {giftsLabel}
            </NavLink>
          </li>
        )}
        {shown.slice(0, room).map((cat, index) => (
          <li
            className={index < room - 2 || cat === current ? "" : "max-[1200px]:hidden"}
            key={cat.slug}
          >
            <Link
              to={`/c/${cat.slug}`}
              aria-current={cat === current ? "true" : undefined}
              className={link}
            >
              {categoryName(cat, i18n.language)}
            </Link>
          </li>
        ))}
        {!signedBuyer && (
          <li className="ml-auto">
            <NavLink to="/orders" className={link}>
              {t("nav.orders")}
            </NavLink>
          </li>
        )}
        <li className={signedBuyer ? "ml-auto" : ""}>
          <Link to="/register?as=seller" className={link}>
            {t("nav.sell")}
          </Link>
        </li>
      </ul>
    </nav>
  );
}
