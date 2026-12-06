import { useTranslation } from "react-i18next";
import { Link, Outlet } from "react-router-dom";

import { ApiStatus } from "../components/ApiStatus";
import { LanguageSwitcher } from "../components/LanguageSwitcher";
import { AccountMenu } from "../features/auth/AccountMenu";

export function Layout() {
  const { t } = useTranslation();

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
          <Link to="/" className="text-lg font-bold text-brand-700">
            {t("app.name")}
          </Link>
          <div className="flex items-center gap-3">
            <AccountMenu />
            <LanguageSwitcher />
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">
        <Outlet />
      </main>
      <footer className="border-t border-stone-200 bg-white">
        <div className="mx-auto max-w-5xl px-4 py-3 text-stone-600">
          <ApiStatus />
        </div>
      </footer>
    </div>
  );
}
