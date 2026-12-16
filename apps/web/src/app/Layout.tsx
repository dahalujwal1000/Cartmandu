import { useTranslation } from "react-i18next";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";

import { LanguageSwitcher } from "../components/LanguageSwitcher";
import { Logo } from "../components/Logo";
import { useCurrentUser } from "../features/auth/api";
import { AccountMenu } from "../features/auth/AccountMenu";
import { LoginDialogProvider } from "../features/auth/login/LoginDialog";
import { CartLink } from "../features/cart/CartLink";
import { MessagesLink } from "../features/chat/MessagesLink";
import { NotificationBell } from "../features/notifications/NotificationBell";
import { SearchBox } from "../features/search/SearchBox";
import { useHomeAds } from "../features/ads/api";
import { categoryName, useCategories } from "../features/catalog/api";
import { Footer } from "./Footer";
import { useRouteTitle } from "../hooks/usePageTitle";

/** Riders and sellers work in Cartmandu; they do not shop in it, so their header drops the shop. */
const WORK_ROLES = new Set(["rider", "seller", "admin"]);

export function Layout() {
  const { pathname } = useLocation();
  const user = useCurrentUser();
  const working = WORK_ROLES.has(user.data?.role ?? "");
  const home = pathname === "/";
  useRouteTitle();

  return (
    <LoginDialogProvider>
      <div className="flex min-h-screen flex-col">
        {home && !working && <PromoStrip />}
        {/* Row 1 stays on screen while scrolling, so search is always one tap away. */}
        <header className="sticky top-0 z-40 bg-brand-900 text-white print:hidden">
          <div className="mx-auto flex max-w-[1180px] flex-wrap items-center gap-x-3 gap-y-2.5 px-4 py-3 sm:gap-x-6 sm:px-6 sm:py-3.5">
            <Link
              to={working ? workHome(user.data?.role) : "/"}
              className="inline-flex min-h-11 min-w-11 items-center rounded-md text-white focus-visible:outline-brass-300"
            >
              {/* Sellers and riders carry messages and alerts too: just the mark on phones. */}
              <Logo compact={working && user.data?.role !== "admin"} />
            </Link>
            {!working && (
              <div className="order-last w-full sm:order-none sm:w-auto sm:flex-[1_1_360px]">
                <SearchBox variant="header" />
              </div>
            )}
            <div className="ml-auto flex items-center gap-1 sm:gap-1.5">
              <LanguageSwitcher />
              {!user.isPending && !working && <WishlistLink />}
              <MessagesLink />
              <NotificationBell />
              {/* Wait for the role: riders and sellers have no cart to ask for. */}
              {!user.isPending && !working && <CartLink />}
              <AccountMenu />
            </div>
          </div>
        </header>
        {!working && <CategoryNav />}
        <main
          className={
            home ? "flex-1" : "mx-auto w-full max-w-[1180px] flex-1 px-4 pt-6 pb-12 sm:px-6 sm:pt-8"
          }
        >
          <Outlet />
        </main>
        <Footer working={working} />
      </div>
    </LoginDialogProvider>
  );
}

/** Row 2 (DESIGN.md 3.2): main categories, then orders and selling on the right. */
const NAV_CATEGORIES = [
  "electronic-devices",
  "womens-fashion",
  "mens-fashion",
  "groceries-pets",
  "home-lifestyle",
  "health-beauty",
];

function CategoryNav() {
  const { t, i18n } = useTranslation();
  const categories = useCategories();
  const shown = NAV_CATEGORIES.flatMap((slug) => {
    const cat = categories.data?.find((c) => c.slug === slug);
    return cat ? [cat] : [];
  });
  const link =
    "inline-flex min-h-11 items-center whitespace-nowrap hover:text-white hover:underline";
  return (
    <nav
      aria-label={t("nav.categories")}
      className="border-t border-navy-line/60 bg-brand-900 text-[0.875rem] text-brand-100 print:hidden"
    >
      <ul className="mx-auto flex max-w-[1180px] items-center gap-x-5 overflow-x-auto px-4 [scrollbar-width:none] sm:px-6">
        <li>
          <NavLink to="/products" end className={`${link} font-semibold text-white`}>
            {t("nav.allCategories")}
          </NavLink>
        </li>
        <li>
          <NavLink to="/deals" className={`${link} font-semibold text-brass-200`}>
            {t("nav.deals")}
          </NavLink>
        </li>
        {shown.map((cat) => (
          <li key={cat.slug}>
            <Link to={`/c/${cat.slug}`} className={link}>
              {categoryName(cat, i18n.language)}
            </Link>
          </li>
        ))}
        <li className="ml-auto">
          <Link to="/orders" className={link}>
            {t("nav.orders")}
          </Link>
        </li>
        <li>
          <Link to="/register?as=seller" className={link}>
            {t("nav.sell")}
          </Link>
        </li>
      </ul>
    </nav>
  );
}

/** Slot top_strip: Cartmandu's own promotion, so it says so rather than "Ad". */
function PromoStrip() {
  const { t } = useTranslation();
  const ads = useHomeAds();
  const promo = ads.data?.promo;
  if (!promo) return null;
  return (
    <aside
      aria-label={t("ads.label.house")}
      className="bg-brass-400 px-4 py-2 text-center text-[0.875rem] font-medium text-brand-900 print:hidden"
    >
      <p className="mx-auto flex min-h-5 max-w-[1180px] flex-wrap items-center justify-center gap-x-2">
        <b>{promo.headline}</b>
        <span aria-hidden="true">·</span>
        <span>{promo.sub}</span>
        <Link
          to={promo.href}
          className="font-semibold underline underline-offset-2 hover:no-underline"
        >
          {promo.cta} →
        </Link>
      </p>
    </aside>
  );
}

function WishlistLink() {
  const { t } = useTranslation();
  return (
    <NavLink
      to="/wishlist"
      aria-label={t("wishlist.title")}
      className={({ isActive }) =>
        `inline-flex h-11 w-11 items-center justify-center rounded-full hover:bg-brand-800 ${
          isActive ? "text-brass-300" : "text-white"
        }`
      }
    >
      <svg
        viewBox="0 0 24 24"
        className="h-6 w-6"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />
      </svg>
    </NavLink>
  );
}

function workHome(role: string | undefined) {
  if (role === "rider") return "/rider";
  if (role === "seller") return "/seller";
  if (role === "admin") return "/admin";
  return "/";
}
