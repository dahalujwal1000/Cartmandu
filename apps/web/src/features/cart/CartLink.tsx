import { useTranslation } from "react-i18next";
import { NavLink } from "react-router-dom";

import { CountBadge } from "../../components/CountBadge";
import { Icon } from "../../components/icons";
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
      <Icon name="cart" className="size-[1.375rem]" />
      <CountBadge count={count} />
    </NavLink>
  );
}
