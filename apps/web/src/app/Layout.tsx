import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, Outlet, useLocation, useNavigationType } from "react-router-dom";

import { LanguageSwitcher } from "../components/LanguageSwitcher";
import { Logo } from "../components/Logo";
import { OfflineStrip } from "../components/OfflineStrip";
import { useCurrentUser } from "../features/auth/api";
import { AccountMenu } from "../features/auth/AccountMenu";
import { LoginDialogProvider } from "../features/auth/login/LoginDialog";
import { CartLink } from "../features/cart/CartLink";
import { MessagesLink } from "../features/chat/MessagesLink";
import { NotificationBell } from "../features/notifications/NotificationBell";
import { MobileShopHeader } from "./MobileShopHeader";
import { SearchBox } from "../features/search/SearchBox";
import { useMediaQuery } from "../hooks/useMediaQuery";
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
import { LogoOrnament } from "../features/sales/LogoOrnament";
import { useShopFestival } from "../features/sales/shopLook";
import { CategoryRow } from "./CategoryRow";
import { Footer } from "./Footer";
import { OrderLink, WishlistLink } from "./HeaderLinks";
import { PhoneTabs } from "./PhoneTabs";
import { useRouteTitle } from "../hooks/usePageTitle";
import { useShowFirstError } from "../hooks/useShowFirstError";

/** The staff wordmark and panel title share a single destination. */
const panels: Partial<Record<string, { to: string; label: string }>> = {
  seller: { to: "/seller", label: "seller.nav" },
  admin: { to: "/admin", label: "admin.nav" },
  rider: { to: "/rider", label: "rider.nav" },
};

const STAFF_PAGE = /^\/(seller|admin|rider)(\/|$)/;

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
    const panelPage = working && STAFF_PAGE.test(pathname);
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
  // On a phone every page of the shop has the same two bars; staff keep their own header.
  const phoneShop = phone && !working && !STAFF_PAGE.test(pathname);
  const product = /^\/products\/[^/]+\/?$/.test(pathname);
  // Pages whose own buttons or writing box stand at the bottom of a phone, instead of the tabs.
  const ownBar = product || /^\/(?:checkout|pay|messages\/[^/]+)(?:\/|$)/.test(pathname);
  // Pages with rows of products use the room of a big screen (--page, styles/index.css). Pages to
  // read or pay on, and staff's own pages, keep the narrower width.
  const wide = /^\/(?:$|products\/?$|c\/|categories|deals|sale\/|gifts|shops\/)/.test(pathname);
  // A conversation fills the screen: only its messages scroll, and the writing box stays put.
  const chat = /^\/messages\/[^/]+/.test(pathname);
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
            className={`shop-frame isolate flex flex-col ${working && !wide ? "[--page:var(--page-reading)]" : ""} ${chat ? "h-dvh" : "min-h-screen"}`}
          >
            {phoneShop ? (
              <MobileShopHeader home={home} product={product} ownBar={ownBar} ornament={ornament}>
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
                  {!working && !phone && (
                    <div className="min-w-0 flex-1">
                      <SearchBox />
                    </div>
                  )}
                  <div
                    className={`ml-auto flex items-center gap-1 sm:gap-1.5 ${working ? "max-[360px]:gap-0" : "max-[376px]:gap-0 lg:gap-0"}`}
                  >
                    <LanguageSwitcher />
                    {!working && user.data?.role === "buyer" && <OrderLink />}
                    {!user.isPending && !working && <WishlistLink />}
                    <MessagesLink />
                    <NotificationBell />
                    {/* Wait for the role: riders and sellers have no cart to ask for. */}
                    {!user.isPending && !working && <CartLink />}
                    <AccountMenu />
                  </div>
                </div>
                {headerEnd}
              </header>
            )}
            {!working && !phone && !buyerAccount && (
              <CategoryRow signedBuyer={user.data?.role === "buyer"} />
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
                    : `mx-auto w-full ${wide ? "max-w-(--page)" : "max-w-(--page-reading)"} flex-1 focus:outline-none px-4 pb-12 sm:px-6 ${tall} ${festive ? (buyerAccount ? "pt-9 md:pt-11" : "pt-9 sm:pt-11") : buyerAccount ? "pt-4 md:pt-9" : "pt-4 sm:pt-8"}`
              }
            >
              <Outlet />
            </main>
            {!chat && <Footer working={working} />}
            {phoneShop && !ownBar && !user.isPending && <PhoneTabs />}
            {festival && full && skyMoves(pathname) && <FestivalSky theme={festival} />}
          </div>
        </PageWidePause.Provider>
      </FestivalPage.Provider>
    </LoginDialogProvider>
  );
}
