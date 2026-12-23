import { useTranslation } from "react-i18next";
import { NavLink } from "react-router-dom";

import { CountBadge } from "../../components/CountBadge";
import { useCurrentUser } from "../auth/api";
import { useUnreadCount } from "./api";

const ROLES = new Set(["buyer", "seller"]);

/** Header bell for buyers and sellers, with the number of unread notifications. */
export function NotificationBell() {
  const { t } = useTranslation();
  const user = useCurrentUser().data;
  const shown = !!user && ROLES.has(user.role) && !user.is_guest;
  const count = useUnreadCount(shown).data?.unread ?? 0;
  if (!shown) return null;

  return (
    <NavLink
      to="/notifications"
      aria-label={t("notifications.bell", { count })}
      className={({ isActive }) =>
        `relative inline-flex h-11 w-11 items-center justify-center rounded-full press-navy ${
          isActive ? "text-brass-200" : "text-white"
        }`
      }
    >
      <svg
        viewBox="0 0 24 24"
        className="h-6 w-6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z" />
        <path d="M10 20.5a2.2 2.2 0 0 0 4 0" />
      </svg>
      <CountBadge count={count} />
    </NavLink>
  );
}
