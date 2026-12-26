import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, NavLink, Outlet, useLocation, useNavigationType } from "react-router-dom";

import { LanguageSwitcher } from "../components/LanguageSwitcher";
import { Icon } from "../components/icons";
import { Logo } from "../components/Logo";
import { OfflineStrip } from "../components/OfflineStrip";
import { useCurrentUser } from "../features/auth/api";
import { AccountMenu } from "../features/auth/AccountMenu";
import { LoginDialogProvider } from "../features/auth/login/LoginDialog";
import { CartLink } from "../features/cart/CartLink";
import { MessagesLink } from "../features/chat/MessagesLink";
import { NotificationBell } from "../features/notifications/NotificationBell";
import { MobileShopHeader, WishlistLink } from "./MobileShopHeader";
import { MobileSearch } from "../features/search/MobileSearch";
import { SearchBox } from "../features/search/SearchBox";
import { useMediaQuery } from "../hooks/useMediaQuery";
import { CategoryMenu } from "../features/catalog/CategoryMenu";
import { categoryName, useCategories } from "../features/catalog/api";
import { useCurrentCategory } from "../features/catalog/useCurrentCategory";
import { useOrders, orderPriority } from "../features/orders/api";
import { useCurrentSales } from "../features/sales/api";
import { FestivalGarland } from "../features/sales/FestivalGarland";
import { FestivalToggle } from "../features/sales/FestivalMotion";
import { PageWidePause } from "../features/sales/festivalPause";
import {
  FestivalPage,
  skinMode,
  skyMoves,
  type PageFestival,
} from "../features/sales/festivalSkin";
import { FestivalSky } from "../features/sales/FestivalSky";
import { giftsPath } from "../features/sales/festivalCalendar";
import { giftsName } from "../features/sales/festivalText";
import { LogoOrnament } from "../features/sales/LogoOrnament";
import { useGiftFestival, useShopFestival } from "../features/sales/shopLook";
import { Footer } from "./Footer";
import { useRouteTitle } from "../hooks/usePageTitle";
import { useShowFirstError } from "../hooks/useShowFirstError";

/** The staff wordmark and panel title share a single destination. */
const panels: Partial<Record<string, { to: string; label: string }>> = {
  seller: { to: "/seller", label: "seller.nav" },
  admin: { to: "/admin", label: "admin.nav" },
  rider: { to: "/rider", label: "rider.nav" },
};

export function Layout() {
  const { pathname, hash, search: query, state } = useLocation();
  const navigation = useNavigationType();
  const searchTerm = pathname === "/products" ? new URLSearchParams(query).get("q") : null;
  const inSearch = state?.mobileSearch === true;
  const previousPage = useRef({ pathname, searchTerm, inSearch });
  const { t } = useTranslation();
  const user = useCurrentUser();
  const panel = panels[user.data?.role ?? ""];
  const working = !!panel;
  // Start new shopping pages at the top. Leave Back/Forward restoration and anchors
  // to the browser, and keep the position when a filter or variant changes.
  useLayoutEffect(() => {
    const changed =
      previousPage.current.pathname !== pathname || previousPage.current.searchTerm !== searchTerm;
    const selected = previousPage.current.inSearch && !inSearch && navigation === "REPLACE";
    previousPage.current = { pathname, searchTerm, inSearch };
    if (selected) document.getElementById("shop-content")?.focus({ preventScroll: true });
    const panelPage = working && /^\/(seller|admin|rider)(\/|$)/.test(pathname);
    if (
      !hash &&
      window.scrollY > 0 &&
      (panelPage || (!working && (selected || (changed && navigation === "PUSH"))))
    ) {
      window.scrollTo(0, 0);
    }
  }, [working, pathname, navigation, hash, searchTerm, inSearch]);
  const home = pathname === "/";
  // Known before the user is: only staff see another account page, and guests are sent to sign in.
  const buyerAccount = /^\/account\/?$/.test(pathname) && !working;
  const phone = useMediaQuery("(width < 64rem)", false);
  const authPage = phone && !working && /^\/(login|register)\/?$/.test(pathname);
  const compact =
    buyerAccount ||
    (phone &&
      !working &&
      /^\/(account|orders|wishlist|checkout|cart|messages|notifications|products\/[^/]+)(\/|$)/.test(
        pathname,
      ));
  const shoppingRoute =
    /^\/(?:$|products\/?$|c\/|sale\/|gifts|deals|wishlist|account|orders\/?$)/.test(pathname);
  const product = /^\/products\/[^/]+\/?$/.test(pathname);
  // Pages with rows of products use the room of a big screen (--page, styles/index.css). Pages to
  // read or pay on, and staff's own pages, keep the narrower width.
  const wide = /^\/(?:$|products\/?$|c\/|deals|sale\/|gifts|shops\/)/.test(pathname);
  // A conversation fills the screen: only its messages scroll, and the writing box stays put.
  const chat = /^\/messages\/[^/]+/.test(pathname);
  const mobileShop = phone && !working && (product || (!compact && shoppingRoute));
  const bottomNav =
    phone &&
    !working &&
    !user.isPending &&
    (!user.data || user.data.role === "buyer") &&
    shoppingRoute;
  useCurrentSales(!user.isPending && !working);
  // A festival dresses the shop (DESIGN.md, Festival themes; ADR 0038): in full on shopping
  // pages, as a stripe where a shopper pays, tracks or chats, and never on staff screens. A sale
  // page wears its own festival.
  const shopFestival = useShopFestival();
  const [pageFestival, setPageFestival] = useState<PageFestival>();
  const festival = working ? undefined : (pageFestival ?? shopFestival)?.theme;
  const skin = festival && skinMode(pathname);
  const festive = skin === "festive";
  const full = !!(pageFestival ?? shopFestival)?.full;
  const ornament = festival && skin && <LogoOrnament theme={festival} />;
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)", false);
  // The page area fills the screen by itself, so the footer is never drawn first and then pushed
  // away by what arrives (components/Skeletons.tsx). Printed pages and staff screens keep their
  // own height.
  const tall = working ? "" : "min-h-svh print:min-h-0";
  // Phones fix purchase actions to the bottom of these pages.
  const purchaseBar = pathname === "/cart" || product;
  const headerEnd = (
    <>
      {skin && <span aria-hidden="true" className="festival-stripe" data-festival={festival} />}
      <OfflineStrip />
    </>
  );
  useRouteTitle();
  useShowFirstError();

  return (
    <LoginDialogProvider>
      <FestivalPage.Provider value={setPageFestival}>
        <PageWidePause.Provider value={festive}>
          <div
            className={`isolate flex flex-col ${working && !wide ? "[--page:var(--page-reading)]" : ""} ${chat ? "h-dvh" : "min-h-screen"} ${bottomNav ? "pb-[calc(4.25rem+env(safe-area-inset-bottom))]" : ""}`}
          >
            {mobileShop ? (
              <MobileShopHeader product={product} ornament={ornament}>
                {headerEnd}
              </MobileShopHeader>
            ) : (
              <header className="sticky top-0 z-40 bg-brand-900 text-white print:hidden">
                <div
                  className={`mx-auto flex max-w-(--page) flex-wrap items-center gap-x-3 gap-y-2.5 px-4 sm:px-6 ${working ? "py-3 max-[360px]:gap-x-1 max-[360px]:px-2 lg:gap-x-5" : "py-2 max-[376px]:gap-x-1 max-[376px]:px-1 lg:gap-x-4 lg:py-3"}`}
                >
                  <Link
                    to={panel?.to ?? "/"}
                    className={`inline-flex min-h-11 min-w-11 items-center rounded-md text-white focus-visible:outline-brass-300 ${working ? "" : "justify-center max-lg:[&_svg]:size-[1.875rem]"}`}
                  >
                    <Logo compact ornament={ornament} />{" "}
                    {panel && (
                      <span className="ml-2 text-sm font-semibold text-brass-200 sm:ml-4 sm:border-l sm:border-navy-line sm:pl-4">
                        {t(panel.label)}
                      </span>
                    )}
                  </Link>
                  {!working && !authPage && !phone && (
                    <div className="min-w-0 flex-1">
                      <SearchBox />
                    </div>
                  )}
                  <div
                    className={`ml-auto flex items-center gap-1 sm:gap-1.5 ${working ? "max-[360px]:gap-0" : "max-[376px]:gap-0 lg:gap-0"}`}
                  >
                    {authPage && (
                      <Link
                        to="/"
                        className="inline-flex min-h-11 items-center gap-1 px-2 text-sm font-medium"
                      >
                        <Icon name="arrow" className="size-4 rotate-180" />
                        {t("shopUI.home")}
                      </Link>
                    )}
                    <LanguageSwitcher />
                    {!authPage && (
                      <>
                        {!working && user.data?.role === "buyer" && !phone && <OrderLink />}
                        {!user.isPending && !working && !phone && <WishlistLink />}
                        {(!phone || working || !compact) && <MessagesLink />}
                        {phone && !working && <MobileSearch iconOnly />}
                        <NotificationBell />
                        {/* Wait for the role: riders and sellers have no cart to ask for. */}
                        {!user.isPending && !working && <CartLink />}
                        <AccountMenu />
                      </>
                    )}
                  </div>
                </div>
                {headerEnd}
              </header>
            )}
            {!working && !compact && !authPage && !(phone && home) && (
              <CategoryNav signedBuyer={user.data?.role === "buyer"} />
            )}
            {festival && festive && (
              <FestivalGarland theme={festival}>
                {!reduced && <FestivalToggle page />}
              </FestivalGarland>
            )}
            <main
              id="shop-content"
              tabIndex={-1}
              className={
                home
                  ? `flex-1 focus:outline-none ${tall}`
                  : chat
                    ? "mx-auto min-h-0 w-full max-w-(--page-reading) flex-1 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] focus:outline-none sm:px-6 sm:py-6"
                    : `mx-auto w-full ${wide ? "max-w-(--page)" : "max-w-(--page-reading)"} flex-1 focus:outline-none px-4 pb-12 sm:px-6 ${tall} ${festive ? (buyerAccount ? "pt-9 md:pt-11" : "pt-9 sm:pt-11") : buyerAccount ? "pt-4 md:pt-9" : "pt-6 sm:pt-8"}`
              }
            >
              <Outlet />
            </main>
            {!chat && <Footer working={working} />}
            {purchaseBar && (
              <div
                aria-hidden="true"
                className="h-[calc(6rem+env(safe-area-inset-bottom))] sm:hidden"
              />
            )}
            {bottomNav && <MobileNav buyer={user.data?.role === "buyer"} />}
            {festival && full && skyMoves(pathname) && <FestivalSky theme={festival} />}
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

/** Letters in a festival's link from which it takes the room of two categories. */
const LONG_LABEL = 16;

function CategoryNav({ signedBuyer }: { signedBuyer: boolean }) {
  const { t, i18n } = useTranslation();
  const categories = useCategories();
  const current = useCurrentCategory();
  const phone = useMediaQuery("(width < 64rem)", false);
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
          <CategoryMenu menu={!phone} className={`${link} gap-1.5 font-semibold text-white`}>
            <Icon name={phone ? "layers" : "menu"} className="size-4" />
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
            <NavLink
              to={giftsPath(gifts.theme)}
              aria-label={giftsLabel}
              className={`${link} font-semibold text-brass-200`}
            >
              {phone ? t("festival.gifts.short") : giftsLabel}
            </NavLink>
          </li>
        )}
        {shown.slice(0, room).map((cat, index) => (
          <li
            className={
              index < room - 2 || cat === current ? "max-lg:hidden" : "max-[1200px]:hidden"
            }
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
          <li className="ml-auto max-lg:hidden">
            <NavLink to="/orders" className={link}>
              {t("nav.orders")}
            </NavLink>
          </li>
        )}
        <li className={signedBuyer ? "ml-auto max-lg:hidden" : "max-lg:hidden"}>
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
        className="press flex min-h-12 flex-col items-center justify-center gap-1 rounded-lg active:bg-stone-200 aria-[current=page]:text-brand-700 aria-[current=page]:font-bold"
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
          ? "press flex min-h-12 flex-col items-center justify-center gap-1 rounded-lg active:bg-stone-200"
          : "relative grid size-11 place-items-center rounded-full press-navy"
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
