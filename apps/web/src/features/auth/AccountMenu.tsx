import { useTranslation } from "react-i18next";
import { Link, NavLink, useNavigate } from "react-router-dom";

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

/** The one place each role works from, linked in the header on wider screens. */
export const WORK_LINKS: Partial<Record<string, { to: string; label: string }>> = {
  buyer: { to: "/orders", label: "orders.nav" },
  seller: { to: "/seller/orders", label: "seller.nav" },
  rider: { to: "/rider", label: "rider.nav" },
};

export function AccountMenu() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { data: user, isPending } = useCurrentUser();
  const logout = useLogout();

  if (isPending) return null;

  if (!user) {
    return (
      <nav aria-label={t("auth.menu.label")} className="flex items-center gap-3 text-sm">
        <Link to="/login" className="px-1 font-medium text-brand-700 hover:underline">
          {t("auth.login.link")}
        </Link>
        {/* Phones reach sign-up from the sign-in page; the header has no room for both. */}
        <Link
          to="/register"
          className="hidden rounded-md bg-brand-700 px-3 py-1.5 font-medium text-white hover:bg-brand-900 sm:inline-block"
        >
          {t("auth.register.link")}
        </Link>
      </nav>
    );
  }

  return (
    <nav aria-label={t("auth.menu.label")} className="flex items-center gap-3 text-sm">
      {WORK_LINKS[user.role] && (
        <NavLink
          to={WORK_LINKS[user.role]!.to}
          className={({ isActive }) =>
            `hidden font-medium sm:inline ${isActive ? "text-brand-700" : "text-stone-700 hover:text-brand-700"}`
          }
        >
          {t(WORK_LINKS[user.role]!.label)}
        </NavLink>
      )}
      {/* An icon on phones, the name on wider screens; the link is named by the user either way. */}
      <NavLink
        to="/account"
        aria-label={user.full_name}
        className={({ isActive }) =>
          `inline-flex h-9 items-center justify-center rounded-full max-sm:w-9 hover:bg-stone-100 sm:rounded-md sm:px-2 ${
            isActive ? "text-brand-700" : "text-stone-800"
          }`
        }
      >
        <span className="sm:hidden">
          <PersonIcon />
        </span>
        <span className="hidden max-w-[10rem] truncate font-medium sm:inline">
          {user.full_name}
        </span>
      </NavLink>
      <button
        type="button"
        onClick={() => logout.mutate(undefined, { onSettled: () => navigate("/") })}
        className="hidden text-stone-600 underline hover:text-stone-900 sm:inline"
      >
        {t("auth.logout")}
      </button>
    </nav>
  );
}
