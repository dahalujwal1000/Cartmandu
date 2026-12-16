import { useTranslation } from "react-i18next";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { SignInLink } from "./login/LoginDialog";

import { useCurrentUser, useLogout } from "./api";

function PersonIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5 20a7 7 0 0 1 14 0" />
    </svg>
  );
}

/** The one place each role works from, linked in the header (always, for riders and sellers). */
export const WORK_LINKS: Partial<Record<string, { to: string; label: string }>> = {
  buyer: { to: "/orders", label: "orders.nav" },
  seller: { to: "/seller", label: "seller.nav" },
  rider: { to: "/rider", label: "rider.nav" },
  admin: { to: "/admin", label: "admin.nav" },
};

export function AccountMenu() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { data: user, isPending } = useCurrentUser();
  const logout = useLogout();

  if (isPending) return null;
  const hi = user ? t("auth.menu.hi", { name: user.full_name.split(" ")[0] }) : "";

  if (!user) {
    return (
      <nav aria-label={t("auth.menu.label")} className="flex items-center gap-1 text-[0.95rem]">
        <SignInLink className="inline-flex min-h-11 items-center justify-center rounded-full font-medium text-white hover:bg-brand-800 max-sm:w-11 sm:rounded-lg sm:px-2.5">
          {/* Phones show the person icon to keep the header on one row; the name stays. */}
          <span className="sm:hidden">
            <PersonIcon />
          </span>
          <span className="max-sm:sr-only">{t("auth.login.link")}</span>
        </SignInLink>
        {/* Phones reach sign-up from the sign-in popup; the header has no room for both. */}
        <Link
          to="/register"
          className="hidden min-h-10 items-center rounded-lg bg-stone-50 px-3.5 font-semibold text-brand-900 hover:bg-white sm:inline-flex"
        >
          {t("auth.register.link")}
        </Link>
      </nav>
    );
  }

  return (
    <nav
      aria-label={t("auth.menu.label")}
      className="flex items-center gap-1 text-[0.95rem] sm:gap-2"
    >
      {WORK_LINKS[user.role] && (
        <NavLink
          to={WORK_LINKS[user.role]!.to}
          className={({ isActive }) =>
            // Riders and sellers live on this link, so it stays visible on phones too.
            `${user.role === "buyer" ? "hidden sm:inline-flex" : "inline-flex"} min-h-11 items-center rounded-md px-2 font-medium ${
              isActive ? "text-brass-200" : "text-brand-100 hover:text-white"
            }`
          }
        >
          {t(WORK_LINKS[user.role]!.label)}
        </NavLink>
      )}
      {/* An icon on phones, "Hi, Sita" on wider screens. Either way the link's name starts with
          those words, so voice control can say what it sees, then says where the link goes. */}
      <NavLink
        to="/account"
        aria-label={`${hi}, ${t("account.title")}`}
        className={({ isActive }) =>
          `inline-flex h-11 items-center justify-center rounded-full max-sm:w-11 hover:bg-brand-800 sm:rounded-lg sm:px-2.5 ${
            isActive ? "text-brass-200" : "text-white"
          }`
        }
      >
        <span className="sm:hidden">
          <PersonIcon />
        </span>
        <span className="hidden max-w-[10rem] truncate font-medium sm:inline">{hi}</span>
      </NavLink>
      <button
        type="button"
        onClick={() => logout.mutate(undefined, { onSettled: () => navigate("/") })}
        className="hidden min-h-11 items-center px-1 text-brand-200 underline hover:text-white sm:inline-flex"
      >
        {t("auth.logout")}
      </button>
    </nav>
  );
}
