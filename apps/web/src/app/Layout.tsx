import { useLayoutEffect, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";

import { LanguageSwitcher } from "../components/LanguageSwitcher";
import { Icon } from "../components/icons";
import { Logo } from "../components/Logo";
import { useCurrentUser } from "../features/auth/api";
import { AccountMenu } from "../features/auth/AccountMenu";
import { LoginDialogProvider } from "../features/auth/login/LoginDialog";
import { CartLink } from "../features/cart/CartLink";
import { MessagesLink } from "../features/chat/MessagesLink";
import { NotificationBell } from "../features/notifications/NotificationBell";
import { SearchBox } from "../features/search/SearchBox";
import { useMediaQuery } from "../hooks/useMediaQuery";
import { categoryName, useCategories } from "../features/catalog/api";
import { useOrders, orderPriority } from "../features/orders/api";
import { useRunningSale } from "../features/sales/api";
import type { FestivalTheme } from "../features/sales/festivalCalendar";
import { FestivalGarland } from "../features/sales/FestivalGarland";
import { FestivalToggle } from "../features/sales/FestivalMotion";
import { PageWidePause } from "../features/sales/festivalPause";
import { FestivalPage, festivalOf, skinMode } from "../features/sales/festivalSkin";
import { FestivalSky } from "../features/sales/FestivalSky";
import { Footer } from "./Footer";
import { useRouteTitle } from "../hooks/usePageTitle";

/** The staff wordmark and panel title share a single destination. */
const panels: Partial<Record<string, { to: string; label: string }>> = {
  seller: { to: "/seller", label: "seller.nav" },
  admin: { to: "/admin", label: "admin.nav" },
  rider: { to: "/rider", label: "rider.nav" },
};

export function Layout() {
  const { pathname } = useLocation();
  const { t } = useTranslation();
  const user = useCurrentUser();
  const panel = panels[user.data?.role ?? ""];
  const working = !!panel;
  useLayoutEffect(() => {
    if (
      working &&
      /^\/(seller|admin|rider)(\/|$)/.test(pathname) &&
      window.scrollY > 0 &&
      !window.location.hash
    ) {
      window.scrollTo(0, 0);
    }
  }, [working, pathname]);
  const home = pathname === "/";
  const buyerAccount =
    (pathname === "/account" || pathname === "/account/") && user.data?.role === "buyer";
  const phone = useMediaQuery("(width < 64rem)", false);
  const storefrontHome = home && !working;
  const cartBesideSearch = storefrontHome && phone;
  const compact =
    buyerAccount ||
    (phone &&
      !working &&
      /^\/(orders|wishlist|checkout|cart|messages|notifications|products\/[^/]+)(\/|$)/.test(
        pathname,
      ));
  const bottomNav =
    phone &&
    !working &&
    !user.isPending &&
    (!user.data || user.data.role === "buyer") &&
    /^\/(?:$|products\/?$|c\/|sale\/|deals|wishlist|account|orders\/?$)/.test(pathname);
  // A running festival dresses the shop (DESIGN.md, Festival themes): in full on shopping
  // pages, as a stripe where a shopper pays, tracks or chats, and never on staff screens. A sale
  // page wears its own festival.
  const shopper = !user.isPending && !working;
  const running = useRunningSale(shopper);
  const [pageFestival, setPageFestival] = useState<FestivalTheme>();
  const festival = shopper ? (pageFestival ?? festivalOf(running?.theme)) : undefined;
  const skin = festival && skinMode(pathname);
  const festive = skin === "festive";
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)", false);
  // Phones fix purchase actions to the bottom of these pages.
  const purchaseBar = pathname === "/cart" || /^\/products\/[^/]+/.test(pathname);
  const [searchOpen, setSearchOpen] = useState(false);
  const search = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (searchOpen && compact) search.current?.querySelector("input")?.focus();
    if (!compact) setSearchOpen(false);
  }, [compact, searchOpen]);
  useRouteTitle();

  return (
    <LoginDialogProvider>
      <FestivalPage.Provider value={setPageFestival}>
        <PageWidePause.Provider value={festive}>
          <div
            className={`flex min-h-screen flex-col ${bottomNav ? "pb-[calc(4.25rem+env(safe-area-inset-bottom))]" : ""}`}
          >
            {/* On the mobile home page, the sticky offset lets the utility row scroll past. */}
            <header
              className={`sticky top-0 z-40 bg-brand-900 text-white print:hidden ${storefrontHome ? "home-search-header" : ""}`}
            >
              <div className="mx-auto flex max-w-[1180px] flex-wrap items-center gap-x-3 gap-y-2.5 px-4 py-3 max-[360px]:gap-x-1 max-[360px]:px-2 sm:px-6 lg:gap-x-5">
                <Link
                  to={panel?.to ?? "/"}
                  aria-label={panel ? t(panel.label) : undefined}
                  className="header-utility inline-flex min-h-11 min-w-11 items-center rounded-md text-white focus-visible:outline-brass-300"
                >
                  <Logo compact />
                  {panel && (
                    <span className="text-sm font-semibold text-brass-200 sm:ml-4 sm:border-l sm:border-navy-line sm:pl-4">
                      {t(panel.label)}
                    </span>
                  )}
                </Link>
                {!working && (
                  <div
                    id="header-search"
                    ref={search}
                    onKeyDown={(event) => {
                      if (searchOpen && event.key === "Escape" && !event.defaultPrevented) {
                        setSearchOpen(false);
                        toggle.current?.focus();
                      }
                    }}
                    className={
                      compact
                        ? `order-last w-full lg:order-none lg:block lg:w-auto lg:min-w-0 lg:flex-1 ${searchOpen ? "" : "hidden"}`
                        : "order-last flex w-full min-w-0 items-center gap-1.5 lg:order-none lg:w-auto lg:flex-1"
                    }
                  >
                    <SearchBox variant="header" />
                    {cartBesideSearch && !user.isPending && (
                      <div className="shrink-0">
                        <CartLink />
                      </div>
                    )}
                  </div>
                )}
                <div className="header-utility ml-auto flex items-center gap-1 max-[360px]:gap-0 sm:gap-1.5">
                  <LanguageSwitcher />
                  {!working && user.data?.role === "buyer" && !phone && <OrderLink />}
                  {!user.isPending && !working && !phone && <WishlistLink />}
                  {(!phone || working || !compact) && <MessagesLink />}
                  {compact && (
                    <button
                      type="button"
                      ref={toggle}
                      aria-label={t("search.label")}
                      aria-controls="header-search"
                      aria-expanded={searchOpen}
                      onClick={() => setSearchOpen(!searchOpen)}
                      className="inline-flex h-11 w-11 items-center justify-center rounded-full hover:bg-brand-800 focus-visible:outline-brass-300 lg:hidden"
                    >
                      <Icon name={searchOpen ? "cross" : "search"} className="h-6 w-6" />
                    </button>
                  )}
                  <NotificationBell />
                  {/* Wait for the role: riders and sellers have no cart to ask for. */}
                  {!user.isPending && !working && !cartBesideSearch && <CartLink />}
                  <AccountMenu />
                </div>
              </div>
              {skin && (
                <span aria-hidden="true" className="festival-stripe" data-festival={festival} />
              )}
            </header>
            {!working && !compact && <CategoryNav signedBuyer={user.data?.role === "buyer"} />}
            {festival && festive && (
              <FestivalGarland theme={festival}>
                {!reduced && <FestivalToggle page />}
              </FestivalGarland>
            )}
            <main
              className={
                home
                  ? "flex-1"
                  : `mx-auto w-full max-w-[1180px] flex-1 px-4 pb-12 sm:px-6 ${festive ? (buyerAccount ? "pt-9 md:pt-11" : "pt-9 sm:pt-11") : buyerAccount ? "pt-4 md:pt-9" : "pt-6 sm:pt-8"}`
              }
            >
              <Outlet />
            </main>
            <Footer working={working} />
            {purchaseBar && (
              <div
                aria-hidden="true"
                className="h-[calc(6rem+env(safe-area-inset-bottom))] sm:hidden"
              />
            )}
            {bottomNav && <MobileNav buyer={user.data?.role === "buyer"} />}
            {festival && festive && <FestivalSky theme={festival} />}
          </div>
        </PageWidePause.Provider>
      </FestivalPage.Provider>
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

function CategoryNav({ signedBuyer }: { signedBuyer: boolean }) {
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
      <ul className="mx-auto flex max-w-[1180px] flex-wrap items-center gap-x-4 px-4 sm:px-6">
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
          <li className="max-lg:hidden" key={cat.slug}>
            <Link to={`/c/${cat.slug}`} className={link}>
              {categoryName(cat, i18n.language)}
            </Link>
          </li>
        ))}
        {!signedBuyer && (
          <li className="ml-auto max-lg:hidden">
            <Link to="/orders" className={link}>
              {t("nav.orders")}
            </Link>
          </li>
        )}
        <li className={signedBuyer ? "ml-auto" : "max-lg:ml-auto"}>
          <Link to="/register?as=seller" className={link}>
            {t("nav.sell")}
          </Link>
        </li>
      </ul>
    </nav>
  );
}

function MobileNav({ buyer }: { buyer: boolean }) {
  const { t } = useTranslation();
  function tab(to: string, icon: "home" | "layers" | "person" | "box", label: string) {
    return (
      <NavLink
        end
        to={to}
        className="flex min-h-12 flex-col items-center justify-center gap-1 aria-[current=page]:text-brand-700 aria-[current=page]:font-bold"
      >
        <Icon name={icon} />
        {label}
      </NavLink>
    );
  }
  return (
    <nav
      aria-label={t("shopUI.shopping")}
      className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 items-center border-t border-stone-200 bg-white px-1 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] text-center text-xs font-medium text-stone-700 lg:hidden print:hidden"
    >
      {tab("/", "home", t("shopUI.home"))}
      {tab("/products", "layers", t("shopUI.browse"))}
      {buyer ? <OrderLink mobile /> : tab("/orders", "box", t("nav.orders"))}
      {tab(
        buyer ? "/account" : "/login",
        "person",
        buyer ? t("auth.menu.label") : t("auth.login.link"),
      )}
    </nav>
  );
}

function OrderLink({ mobile = false }: { mobile?: boolean }) {
  const { t } = useTranslation();
  const orders = useOrders();
  const active = orders.data?.pages
    .flatMap((page) => page.items)
    .filter((order) => orderPriority(order.status) < 2)
    .sort((a, b) => orderPriority(a.status) - orderPriority(b.status))[0];
  const label = active ? t("home.yours.track") : t("nav.orders");
  return (
    <NavLink
      to={active ? "/orders/" + active.id : "/orders"}
      aria-label={label}
      title={label}
      className={
        mobile
          ? "flex min-h-12 flex-col items-center justify-center gap-1"
          : "relative grid size-11 place-items-center rounded-full hover:bg-brand-800"
      }
    >
      <span className="relative">
        <Icon name="box" />
        {active && (
          <span className="absolute -top-1 -right-1 size-2.5 rounded-full bg-brass-400 ring-1 ring-current" />
        )}
      </span>
      {mobile && label}
    </NavLink>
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
