import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router-dom";

import { CountBadge } from "../components/CountBadge";
import { Icon, type IconName } from "../components/icons";
import { useCurrentUser } from "../features/auth/api";
import { useCart } from "../features/cart/api";
import { useThreads } from "../features/chat/api";
import { useUnreadCount } from "../features/notifications/api";
import { useActiveOrder } from "../features/orders/api";

/** The pages each tab stands for. */
const TABS = {
  home: /^\/$/,
  categories: /^\/(?:categories|products|deals)\/?$|^\/(?:c|gifts|sale)(?:\/|$)/,
  cart: /^\/cart\/?$/,
  orders: /^\/(?:orders|track)(?:\/|$)/,
  account: /^\/(?:account|wishlist|messages|notifications|login|register)\/?$/,
};

/**
 * The five tabs at the bottom of a phone (DESIGN.md, Phones), on every page of the shop that has no
 * bar of its own there. They are only for shoppers: staff have their panels.
 */
export function PhoneTabs() {
  const { t } = useTranslation();
  const user = useCurrentUser().data;
  return (
    <nav
      aria-label={t("shopUI.shopping")}
      className="phone-tabs grid grid-cols-5 border-t border-stone-200 bg-white text-stone-700 lg:hidden print:hidden"
    >
      <Tab to="/" tab="home" icon="home" text={t("shopUI.home")} />
      <Tab to="/categories" tab="categories" icon="layers" text={t("nav.categories")} />
      <CartTab />
      {user ? <OrdersTab /> : <Tab to="/orders" tab="orders" icon="box" text={t("nav.orders")} />}
      {user ? (
        <AccountTab guest={user.is_guest} />
      ) : (
        <Tab to="/login" tab="account" icon="person" text={t("auth.login.link")} />
      )}
    </nav>
  );
}

type TabProps = {
  to: string;
  tab: keyof typeof TABS;
  icon: IconName;
  text: string;
  /** What a screen reader says when a number or dot on the icon says more than the text. */
  label?: string;
  children?: ReactNode;
};

function Tab({ to, tab, icon, text, label, children }: TabProps) {
  const { pathname } = useLocation();
  const here = pathname === to ? "page" : "true";
  return (
    <Link to={to} aria-label={label} aria-current={TABS[tab].test(pathname) ? here : undefined}>
      {/* The word comes first, then the number, as in the name that is read out. */}
      {text}{" "}
      <span className="relative order-first">
        <Icon name={icon} />
        {children}
      </span>
    </Link>
  );
}

function CartTab() {
  const { t } = useTranslation();
  const count = useCart().data?.item_count ?? 0;
  return (
    <Tab
      to="/cart"
      tab="cart"
      icon="cart"
      text={t("shopUI.cart")}
      label={t("cart.linkLabel", { count })}
    >
      <CountBadge count={count} on="white" />
    </Tab>
  );
}

/** Leads straight to the order that is on its way, when there is one. */
function OrdersTab() {
  const { t } = useTranslation();
  const active = useActiveOrder();
  return (
    <Tab
      to={active ? `/orders/${active.id}` : "/orders"}
      tab="orders"
      icon="box"
      text={t("nav.orders")}
      label={active ? `${t("nav.orders")}: ${t("home.yours.track")}` : undefined}
    >
      {active && <Dot />}
    </Tab>
  );
}

function AccountTab({ guest }: { guest: boolean }) {
  const { t } = useTranslation();
  const notifications = useUnreadCount(!guest).data?.unread ?? 0;
  const messages = useThreads(!guest).data?.unread_total ?? 0;
  const news = notifications + messages > 0;
  return (
    <Tab
      to="/account"
      tab="account"
      icon="person"
      text={t("auth.menu.label")}
      label={news ? t("shopUI.accountNew") : undefined}
    >
      {news && <Dot />}
    </Tab>
  );
}

function Dot() {
  return (
    <span className="absolute -top-0.5 -right-1 size-2.5 rounded-full bg-madder-600 ring-2 ring-white" />
  );
}
