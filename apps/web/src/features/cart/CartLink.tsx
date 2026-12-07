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
        `relative inline-flex h-9 w-9 items-center justify-center rounded-full hover:bg-stone-100 ${
          isActive ? "text-brand-700" : "text-stone-700"
        }`
      }
    >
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
        <path d="M3 4h2l2.4 11.2a1 1 0 0 0 1 .8h8.9a1 1 0 0 0 1-.8L20 8H6.2" />
        <circle cx="9.5" cy="19.5" r="1.25" />
        <circle cx="17" cy="19.5" r="1.25" />
      </svg>
      {count > 0 && (
        <span
          aria-hidden="true"
          className="absolute -right-0.5 -top-0.5 min-w-[1.15rem] rounded-full bg-brand-700 px-1 text-center text-[0.7rem] font-semibold leading-[1.15rem] text-white"
        >
          {shown}
        </span>
      )}
    </NavLink>
  );
}
