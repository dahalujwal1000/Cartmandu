import { useTranslation } from "react-i18next";
import { NavLink } from "react-router-dom";

import { Icon } from "../components/icons";
import { useActiveOrder } from "../features/orders/api";

const round = "relative grid size-11 shrink-0 place-items-center rounded-full press-navy";

/** The computer header's round links that belong to no feature's own file. */
export function WishlistLink() {
  const { t } = useTranslation();
  return (
    <NavLink
      to="/wishlist"
      aria-label={t("wishlist.title")}
      className={`${round} focus-visible:outline-brass-300 aria-[current=page]:text-brass-300`}
    >
      <Icon name="heart" className="size-[1.375rem]" />
    </NavLink>
  );
}

export function OrderLink() {
  const { t } = useTranslation();
  const active = useActiveOrder();
  const label = active ? t("home.yours.track") : t("nav.orders");
  return (
    <NavLink
      to={active ? "/orders/" + active.id : "/orders"}
      aria-label={label}
      title={label}
      className={round}
    >
      <span className="relative">
        <Icon name="box" />
        {active && (
          <span className="absolute -top-1 -right-1 size-2.5 rounded-full bg-brass-400 ring-1 ring-current" />
        )}
      </span>
    </NavLink>
  );
}
