import { useTranslation } from "react-i18next";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";

import { LanguageSwitcher } from "../components/LanguageSwitcher";
import { Logo } from "../components/Logo";
import { useCurrentUser } from "../features/auth/api";
import { AccountMenu } from "../features/auth/AccountMenu";
import { LoginDialogProvider } from "../features/auth/login/LoginDialog";
import { CartLink } from "../features/cart/CartLink";
import { NotificationBell } from "../features/notifications/NotificationBell";
import { SearchBox } from "../features/search/SearchBox";
import { Footer } from "./Footer";
import { useRouteTitle } from "../hooks/usePageTitle";

/** Riders and sellers work in Cartmandu; they do not shop in it, so their header drops the shop. */
const WORK_ROLES = new Set(["rider", "seller", "admin"]);

export function Layout() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const user = useCurrentUser();
  const working = WORK_ROLES.has(user.data?.role ?? "");
  const home = pathname === "/";
  useRouteTitle();
  // The home page carries its own large search; the header does not repeat it there.
  const showSearch = !working && !home;

  return (
    <LoginDialogProvider>
      <div className="flex min-h-screen flex-col">
        <header className="bg-brand-900 text-white print:hidden">
          {/* Phones: brand and controls on one row, search full width below. */}
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-3 gap-y-2.5 px-4 py-2.5 sm:gap-x-4 sm:py-3">
            <div className="flex items-center gap-6">
              <Link
                to={working ? workHome(user.data?.role) : "/"}
                className="rounded-md text-white focus-visible:outline-brass-300"
              >
                <Logo />
              </Link>
              {!working && (
                <NavLink
                  to="/products"
                  className={({ isActive }) =>
                    `hidden text-[0.95rem] font-medium sm:inline ${isActive ? "text-brass-200" : "text-brand-100 hover:text-white"}`
                  }
                >
                  {t("catalog.allProducts")}
                </NavLink>
              )}
            </div>
            {showSearch && (
              <div className="order-last w-full sm:order-none sm:w-auto sm:flex-1 sm:px-2">
                <SearchBox variant="header" />
              </div>
            )}
            <div className="flex items-center sm:gap-1.5">
              <LanguageSwitcher />
              {/* Wait for the role: riders and sellers have no cart to ask for. */}
              <NotificationBell />
              {!user.isPending && !working && <CartLink />}
              <AccountMenu />
            </div>
          </div>
        </header>
        <main
          className={home ? "flex-1" : "mx-auto w-full max-w-6xl flex-1 px-4 pt-6 pb-12 sm:pt-8"}
        >
          <Outlet />
        </main>
        <Footer working={working} />
      </div>
    </LoginDialogProvider>
  );
}

function workHome(role: string | undefined) {
  if (role === "rider") return "/rider";
  if (role === "seller") return "/seller";
  if (role === "admin") return "/admin";
  return "/";
}
