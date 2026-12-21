import { useTranslation } from "react-i18next";
import { NavLink } from "react-router-dom";

import { formatNumber } from "../../lib/money";
import { useCart } from "./api";

export function CartLink() {
  const { t, i18n } = useTranslation();
  const cart = useCart();
  const count = cart.data?.item_count ?? 0;
  const shown = count > 99 ? "99+" : formatNumber(count, i18n.language);

  return (
    <NavLink
      to="/cart"
      aria-label={t("cart.linkLabel", { count })}
      className={({ isActive }) =>
        `relative inline-flex h-11 w-11 items-center justify-center rounded-full hover:bg-brand-800 ${
          isActive ? "text-brass-200" : "text-white"
        }`
      }
    >
      <svg
        viewBox="0 0 24 24"
        className="size-[1.375rem]"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M3 4h2l2.4 11.2a1 1 0 0 0 1 .8h8.9a1 1 0 0 0 1-.8L20 8H6.2" />
        <circle cx="9.5" cy="19.5" r="1.25" />
        <circle cx="17" cy="19.5" r="1.25" />
      </svg>
      {count > 0 && (
        <span
          aria-hidden="true"
          className="absolute top-0.5 right-0 min-w-[1.125rem] rounded-full bg-brass-400 px-1 text-center text-xs leading-[1.125rem] font-bold text-brand-900 ring-2 ring-brand-900"
        >
          {shown}
        </span>
      )}
    </NavLink>
  );
}
