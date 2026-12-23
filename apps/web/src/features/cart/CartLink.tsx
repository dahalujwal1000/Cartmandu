import { useTranslation } from "react-i18next";
import { NavLink } from "react-router-dom";

import { CountBadge } from "../../components/CountBadge";
import { useCart } from "./api";

export function CartLink() {
  const { t } = useTranslation();
  const cart = useCart();
  const count = cart.data?.item_count ?? 0;

  return (
    <NavLink
      to="/cart"
      aria-label={t("cart.linkLabel", { count })}
      className={({ isActive }) =>
        `relative inline-flex h-11 w-11 items-center justify-center rounded-full press-navy ${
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
      <CountBadge count={count} />
    </NavLink>
  );
}
