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
        {/* Phones: brand and controls on one row, search full width below. */}
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2.5 px-4 py-2.5 sm:py-3">
          <div className="flex items-center gap-5">
            <Link to="/" className="text-lg font-bold tracking-tight text-brand-700">
              {t("app.name")}
            </Link>
            <NavLink
              to="/products"
              className={({ isActive }) =>
                `hidden text-sm font-medium sm:inline ${isActive ? "text-brand-700" : "text-stone-700 hover:text-brand-700"}`
              }
            >
              {t("catalog.allProducts")}
            </NavLink>
          </div>
          <div className="order-last w-full sm:order-none sm:w-auto sm:flex-1 sm:px-4">
            <SearchBox />
          </div>
          <div className="flex items-center gap-1.5 sm:gap-3">
            <LanguageSwitcher />
            <CartLink />
            <AccountMenu />
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:py-8">
        <Outlet />
      </main>
      <footer className="mt-8 border-t border-stone-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-5 text-sm text-stone-600 sm:flex-row sm:items-center sm:justify-between">
          <p>
            <span className="font-semibold text-brand-700">{t("app.name")}</span>
            <span className="mx-2 text-stone-300" aria-hidden="true">
              ·
            </span>
            {t("app.tagline")}
          </p>
          <div className="text-xs text-stone-500">
            <ApiStatus />
          </div>
        </div>
      </footer>
    </div>
  );
}
