import { useTranslation } from "react-i18next";
import { Link, NavLink, Outlet } from "react-router-dom";

import { ApiStatus } from "../components/ApiStatus";
import { LanguageSwitcher } from "../components/LanguageSwitcher";
import { AccountMenu } from "../features/auth/AccountMenu";
import { CartLink } from "../features/cart/CartLink";
import { SearchBox } from "../features/search/SearchBox";

export function Layout() {
  const { t } = useTranslation();

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
          <div className="flex items-center gap-5">
            <Link to="/" className="text-lg font-bold text-brand-700">
              {t("app.name")}
            </Link>
            <NavLink
              to="/products"
              className={({ isActive }) =>
                `text-sm font-medium ${isActive ? "text-brand-700" : "text-stone-700 hover:text-brand-700"}`
              }
            >
              {t("catalog.allProducts")}
            </NavLink>
          </div>
          <div className="order-last w-full sm:order-none sm:w-auto sm:flex-1 sm:px-4">
            <SearchBox />
          </div>
          <div className="flex items-center gap-3">
            <CartLink />
            <AccountMenu />
            <LanguageSwitcher />
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        <Outlet />
      </main>
      <footer className="border-t border-stone-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-3 text-stone-600">
          <ApiStatus />
        </div>
      </footer>
    </div>
  );
}
