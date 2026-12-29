import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useNavigate } from "react-router-dom";

import type { User, OrderSummary } from "../../api/client";
import { Avatar } from "../../components/Panel";
import { Box, Loading } from "../../components/Skeletons";
import { CountBadge } from "../../components/CountBadge";
import { Icon, type IconName } from "../../components/icons";
import { useSectionInView } from "../../components/WorkLayout";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { type Language, SUPPORTED_LANGUAGES, switchLanguage } from "../../i18n";
import { formatNumber, formatNpr } from "../../lib/money";
import { useLogout } from "../auth/api";
import { useThreads } from "../chat/api";
import { AddressBook } from "../checkout/AddressBook";
import { useUnreadCount } from "../notifications/api";
import { ACTIVE_STATUSES, useOrders } from "../orders/api";
import { handover } from "../orders/handover";
import { OrderStatusBadge } from "../orders/OrderStatusBadge";
import {
  NotificationsSection,
  PasswordSection,
  PrivacySection,
  ProfileSection,
} from "./AccountSettings";

const sections = [
  ["profile", "person", "account.profile.title"],
  ["addresses", "pin", "address.bookTitle"],
  ["password", "lock", "account.security"],
  ["notifications", "bell", "account.notifications.title"],
  ["privacy", "shield", "account.privacy.title"],
] as const;
const sectionIds = sections.map(([id]) => id).join(",");

export function BuyerAccount({ user }: { user: User }) {
  const { t, i18n } = useTranslation();
  const phone = useMediaQuery("(width < 48rem)", false);
  const tabs = useMediaQuery("(width < 64rem)", false); // app/PhoneTabs.tsx, and no bell on top
  const menu = useRef<HTMLElement>(null);
  const { hash, key } = useLocation();
  useEffect(() => {
    if (!hash) return;
    const frame = requestAnimationFrame(() =>
      document.getElementById(hash.slice(1))?.scrollIntoView?.({ block: "start" }),
    );
    return () => cancelAnimationFrame(frame);
  }, [hash, key]);
  const current = useSectionInView(sectionIds, menu, false);
  const navigate = useNavigate();
  const logout = useLogout();
  const unread = useThreads(!user.is_guest).data?.unread_total ?? 0;
  const news = useUnreadCount(!user.is_guest).data?.unread ?? 0;
  const orders = useOrders();
  const loaded = orders.data?.pages.flatMap((page) => page.items);
  const latest = loaded?.find((order) => ACTIVE_STATUSES.includes(order.status)) ?? loaded?.[0];
  // Beside the tabs there is a place for what the computer's header holds. Orders are a tab.
  const bell = tabs && !user.is_guest;
  const shopping: { to: string; icon: IconName; text: string; unread?: number; label?: string }[] =
    [
      ...(bell && phone
        ? []
        : [{ to: "/orders", icon: "box" as const, text: t("account.myOrders") }]),
      ...(bell
        ? [
            {
              to: "/notifications",
              icon: "bell" as const,
              text: t("notifications.title"),
              unread: news,
              label: t("notifications.bell", { count: news }),
            },
          ]
        : []),
      { to: "/wishlist", icon: "heart", text: t("wishlist.title") },
      {
        to: "/messages",
        icon: "chat",
        text: t("chat.title"),
        unread,
        label: t("chat.linkUnread", { count: unread }),
      },
    ];
  const link =
    "flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium text-stone-700 hover:bg-white hover:text-brand-800";
  const anchor = ([id, icon, label]: (typeof sections)[number]) => (
    <Link
      key={id}
      to={"#" + id}
      aria-current={current === id ? "location" : undefined}
      className={
        link +
        " aria-[current=location]:bg-white aria-[current=location]:font-semibold aria-[current=location]:text-brand-900 aria-[current=location]:ring-1 aria-[current=location]:ring-stone-200"
      }
    >
      <Icon name={icon} className="size-[18px]" />
      {t(label)}
    </Link>
  );
  const signOut = (
    <button
      type="button"
      className="btn-ghost text-red-800 hover:bg-red-50 max-md:surface max-md:w-full"
      disabled={logout.isPending}
      onClick={() => logout.mutate(undefined, { onSettled: () => navigate("/") })}
    >
      {t("auth.logout")}
    </button>
  );
  return (
    <div className="grid min-w-0 grid-cols-1 gap-y-3 md:grid-cols-[12.5rem_minmax(0,1fr)] md:items-start md:gap-x-8 md:gap-y-6 lg:grid-cols-[13.5rem_minmax(0,1fr)] lg:gap-x-12">
      <div className="flex min-w-0 items-center gap-4 md:col-start-2 md:row-start-1 md:gap-5">
        <Avatar name={user.full_name} size="lg" />
        <div className="min-w-0 space-y-1 [overflow-wrap:anywhere]">
          <h1 className="sr-only">{t("account.title")}</h1>
          <p className="page-title font-display">{user.full_name}</p>
          <p className="text-sm text-stone-600 md:text-base">
            {user.email ?? t("account.profile.noEmail")}
          </p>
        </div>
      </div>
      <aside
        ref={menu}
        className="min-w-0 md:sticky md:top-(--work-top) md:col-start-1 md:row-span-2 md:row-start-1 md:max-h-[calc(100dvh-var(--work-top)-1rem)] md:overflow-y-auto md:p-1"
      >
        <nav aria-label={t("account.nav")}>
          {!phone && (
            <>
              <p className="mb-2 px-3 text-sm font-semibold text-stone-700">
                {t("auth.menu.label")}
              </p>
              {anchor(sections[0])}
            </>
          )}
          <div
            role="group"
            aria-label={t("account.shortcuts")}
            className="grid grid-cols-3 gap-2 md:block"
          >
            {shopping.map(({ to, icon, text, unread = 0, label }) => (
              <Link
                key={to}
                to={to}
                aria-label={unread ? label : undefined}
                className={
                  link +
                  " max-md:surface max-md:flex-col max-md:justify-center max-md:gap-1 max-md:px-1 max-md:py-2.5 max-md:text-center max-md:text-sm max-md:text-brand-900"
                }
              >
                {text}{" "}
                <span className="relative order-first">
                  <Icon name={icon} className="size-[18px]" />
                  {phone && <CountBadge count={unread} on="white" />}
                </span>
                {!phone && unread > 0 && (
                  <span aria-hidden="true" className="ml-auto">
                    ({formatNumber(unread, i18n.language)})
                  </span>
                )}
              </Link>
            ))}
          </div>
          {!phone && (
            <>
              <div className="my-3 border-y border-stone-200 py-3">
                {sections.slice(1).map(anchor)}
              </div>
              {signOut}
            </>
          )}
        </nav>
      </aside>
      <div className="min-w-0 space-y-3 md:col-start-2 md:space-y-6 [&_section[id]]:scroll-mt-(--section-offset)">
        {orders.isPending && (
          // The card's height, so the sections below it stay where they are when it arrives.
          <Loading>
            <Box className="h-35.5 rounded-xl" />
          </Loading>
        )}
        {latest && <LatestOrder order={latest} newest={!ACTIVE_STATUSES.includes(latest.status)} />}
        <ProfileSection user={user} compact={phone} />
        <AddressBook />
        <div className="max-md:surface max-md:divide-y max-md:divide-stone-200 md:space-y-3">
          <PasswordSection compact={phone} collapsible />
          <NotificationsSection buyer={user} compact={phone} />
          <PrivacySection user={user} compact={phone} />
          {phone && <LanguageRow />}
          <Link
            to="/register?as=seller"
            className="flex min-h-14 items-center gap-3 px-4 text-sm font-medium lg:hidden"
          >
            <Icon name="store" className="size-[18px]" />
            {t("nav.sell")}
            <Icon name="chevron" className="ml-auto size-4 text-stone-500" />
          </Link>
        </div>
        {phone && signOut}
      </div>
    </div>
  );
}

function LanguageRow() {
  const { t, i18n } = useTranslation();
  return (
    <label className="flex min-h-14 items-center gap-3 px-4 text-sm font-medium">
      <Icon name="globe" className="size-[18px]" />
      {t("language.label")}
      <select
        className="ml-auto min-h-11 bg-transparent px-1 text-stone-600"
        value={i18n.resolvedLanguage}
        onChange={(e) => void switchLanguage(e.target.value as Language)}
      >
        {SUPPORTED_LANGUAGES.map((lang) => (
          <option key={lang} value={lang} lang={lang}>
            {t("language." + lang)}
          </option>
        ))}
      </select>
    </label>
  );
}

function LatestOrder({ order, newest }: { order: OrderSummary; newest: boolean }) {
  const { t, i18n } = useTranslation();
  const moving = ACTIVE_STATUSES.includes(order.status);
  const delivered = order.status === "COMPLETED";
  const stage = delivered
    ? 3
    : order.status === "DELIVERED_AWAITING_OTP"
      ? 2
      : order.status === "SHIPPED"
        ? 1
        : 0;
  const steps = ["placed", "shipped", "atDoor", "delivered"] as const;
  return (
    <div className="surface grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 px-4 py-3 md:gap-y-4 md:p-5 lg:flex lg:flex-wrap lg:p-6">
      <span className="text-sm font-semibold text-stone-700">
        {t(newest ? "account.latestOrder" : "account.activeOrder")}
      </span>
      <div className="flex flex-wrap items-center gap-2 max-lg:col-span-2 max-lg:row-start-2">
        <span className="text-sm font-semibold whitespace-nowrap">{order.number}</span>
        <OrderStatusBadge status={order.status} pickup={order.pickup} />
      </div>
      <span className="money ml-auto font-semibold md:text-lg">
        {formatNpr(order.total_paisa, i18n.language)}
      </span>
      <Link
        to={"/orders/" + order.id}
        aria-label={
          t("orders.number", { number: order.number }) +
          " · " +
          t(moving ? "account.track" : "orders.view")
        }
        className="btn-primary order-last max-lg:col-span-2 lg:order-none"
      >
        {t(moving ? "account.track" : "orders.view")}
        <Icon name="arrow" className="size-4" />
      </Link>
      {(moving || delivered) && (
        <ol
          aria-label={t("orders.progress")}
          className="col-span-2 grid w-full grid-cols-4 gap-1.5"
        >
          {steps.map((step, i) => (
            <li
              key={step}
              aria-current={i === stage ? "step" : undefined}
              className={i <= stage ? "font-semibold text-brand-900" : "text-stone-600"}
            >
              <div
                className={"h-1 rounded-full " + (i <= stage ? "bg-brand-800" : "bg-stone-200")}
              />
              <span className="mt-2 block text-sm max-md:sr-only">
                {t("orders.steps." + step, handover(order))}
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
