import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";

import { useCurrentUser, useLogout } from "./api";

export function AccountMenu() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { data: user, isPending } = useCurrentUser();
  const logout = useLogout();

  if (isPending) return null;

  if (!user) {
    return (
      <nav aria-label={t("auth.menu.label")} className="flex items-center gap-3 text-sm">
        <Link to="/login" className="font-medium text-brand-700">
          {t("auth.login.link")}
        </Link>
        <Link
          to="/register"
          className="rounded-md bg-brand-700 px-3 py-1.5 font-medium text-white hover:bg-brand-900"
        >
          {t("auth.register.link")}
        </Link>
      </nav>
    );
  }

  return (
    <nav aria-label={t("auth.menu.label")} className="flex items-center gap-3 text-sm">
      <Link to="/account" className="max-w-[10rem] truncate font-medium">
        {user.full_name}
      </Link>
      <button
        type="button"
        onClick={() => logout.mutate(undefined, { onSettled: () => navigate("/") })}
        className="text-stone-600 underline"
      >
        {t("auth.logout")}
      </button>
    </nav>
  );
}
