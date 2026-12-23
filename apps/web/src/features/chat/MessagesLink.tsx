import { useTranslation } from "react-i18next";
import { NavLink } from "react-router-dom";

import { CountBadge } from "../../components/CountBadge";
import { useCurrentUser } from "../auth/api";
import { useThreads } from "./api";

const ROLES = new Set(["buyer", "seller"]);

/** Header link to the conversations with sellers (or buyers), with the unread count (N14). */
export function MessagesLink() {
  const { t } = useTranslation();
  const user = useCurrentUser().data;
  const shown = !!user && ROLES.has(user.role) && !user.is_guest;
  const count = useThreads(shown).data?.unread_total ?? 0;
  if (!shown) return null;

  return (
    <NavLink
      to="/messages"
      aria-label={count > 0 ? t("chat.linkUnread", { count }) : t("chat.title")}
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
        <path d="M4 5h16v11H9l-5 4z" />
      </svg>
      <CountBadge count={count} />
    </NavLink>
  );
}
