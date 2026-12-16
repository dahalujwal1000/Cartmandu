import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";

import type { User } from "../../api/client";
import { Avatar, StatusChip, type ChipTone } from "../../components/Panel";
import { Icon, type IconName } from "../../components/icons";
import { WorkLayout, useSectionInView, type WorkNavItem } from "../../components/WorkLayout";
import {
  NotificationsSection,
  PasswordSection,
  PrivacySection,
  ProfileSection,
} from "../account/AccountSettings";
import { TwoFactorSection } from "../account/TwoFactorSection";
import { AddressBook } from "../checkout/AddressBook";
import { OrderStatusBadge } from "../orders/OrderStatusBadge";
import { ACTIVE_STATUSES, useOrders } from "../orders/api";
import { useCurrentUser, useLogout } from "./api";

const SELLER_TONE: Record<string, ChipTone> = {
  verified: "green",
  pending: "navy",
  rejected: "red",
};

/**
 * Who you are, the way into your work (orders, shop, deliveries or the admin panel), then
 * settings, one card each. From 768px a menu of the sections stays beside them.
 */
export function AccountPage() {
  const { t } = useTranslation();
  const { data: user } = useCurrentUser();
  const sections = user ? sectionsFor(user) : [];
  const current = useSectionInView(sections.map((s) => s.id));
  if (!user) return null; // RequireRole guarantees a user

  const nav: WorkNavItem[] = sections.map((s) => ({ to: `#${s.id}`, label: t(s.label) }));

  return (
    <WorkLayout navLabel={t("account.nav")} groups={[{ items: nav }]} current={current}>
      <div className="space-y-5">
        <Identity user={user} />
        <Shortcut user={user} />
        <ProfileSection user={user} />
        {user.role === "buyer" && <AddressBook />}
        <PasswordSection />
        {user.role === "admin" && <TwoFactorSection />}
        {(user.role === "buyer" || user.role === "seller") && <NotificationsSection />}
        <PrivacySection user={user} />
      </div>
    </WorkLayout>
  );
}

function sectionsFor(user: User) {
  return [
    { id: "profile", label: "account.profile.title" },
    ...(user.role === "buyer" ? [{ id: "addresses", label: "address.bookTitle" }] : []),
    { id: "password", label: "account.password.title" },
    ...(user.role === "admin" ? [{ id: "two-step", label: "auth.twoFactor.title" }] : []),
    ...(user.role === "buyer" || user.role === "seller"
      ? [{ id: "notifications", label: "account.notifications.title" }]
      : []),
    { id: "privacy", label: "account.privacy.title" },
  ];
}

/** The page title with the person it belongs to: initials, name, email and account type. */
function Identity({ user }: { user: User }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const logout = useLogout();

  return (
    <div className="flex items-start gap-4">
      <Avatar name={user.full_name} size="lg" />
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex items-center justify-between gap-3">
          <h1 className="page-title">{t("account.title")}</h1>
          {/* Phones only: from 640px the header has its own Sign out. */}
          <button
            type="button"
            disabled={logout.isPending}
            onClick={() => logout.mutate(undefined, { onSettled: () => navigate("/") })}
            className="btn-secondary px-3 sm:hidden"
          >
            {t("auth.logout")}
          </button>
        </div>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.9375rem]">
          <span className="font-semibold text-stone-900">{user.full_name}</span>
          <span className="break-all text-stone-600">
            {user.email ?? t("account.profile.noEmail")}
          </span>
          <StatusChip tone="navy">
            <span className="sr-only">{t("auth.fields.accountType")}: </span>
            {t(`auth.roles.${user.role}`)}
          </StatusChip>
        </p>
      </div>
    </div>
  );
}

/** One row into the place this person works or shops: orders, shop, deliveries or admin. */
function Shortcut({ user }: { user: User }) {
  const { t } = useTranslation();
  const shop = user.seller_profile;

  if (user.role === "seller" && shop) {
    const status = shop.verification_status;
    return (
      <ShortcutRow
        to="/seller"
        icon="store"
        title={<span lang="en">{shop.business_name}</span>}
        chip={
          <StatusChip tone={SELLER_TONE[status] ?? "neutral"}>
            {t(`account.sellerChip.${status}`)}
          </StatusChip>
        }
        body={status === "verified" ? t("seller.cardBody") : t(`account.sellerStatus.${status}`)}
      />
    );
  }
  if (user.role === "rider") {
    return (
      <ShortcutRow to="/rider" icon="scooter" title={t("rider.title")} body={t("rider.cardBody")} />
    );
  }
  if (user.role === "admin") {
    return (
      <ShortcutRow
        to="/admin"
        icon="shield"
        title={t("admin.cardTitle")}
        body={t("admin.cardBody")}
      />
    );
  }
  return <OrdersShortcut />;
}

/** A shopper's way to their orders, with the newest one still moving (list is newest first). */
function OrdersShortcut() {
  const { t } = useTranslation();
  const orders = useOrders();
  const active = orders.data?.pages[0]?.items.find((o) => ACTIVE_STATUSES.includes(o.status));
  return (
    <ShortcutRow
      to="/orders"
      icon="box"
      title={t("account.myOrders")}
      body={
        active ? (
          <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>{t("account.inProgress", { number: active.number })}</span>
            <OrderStatusBadge status={active.status} />
          </span>
        ) : (
          t("account.myOrdersBody")
        )
      }
    />
  );
}

function ShortcutRow({
  to,
  icon,
  title,
  chip,
  body,
}: {
  to: string;
  icon: IconName;
  title: ReactNode;
  chip?: ReactNode;
  body: ReactNode;
}) {
  return (
    <Link
      to={to}
      className="surface group flex items-center gap-4 p-4 transition-colors duration-150 hover:border-brand-200 hover:bg-brand-50/40 sm:px-5"
    >
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 ring-1 ring-brand-100 ring-inset">
        <Icon name={icon} className="h-[22px] w-[22px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-semibold text-stone-900">{title}</span>
          {chip}
        </span>
        <span className="mt-0.5 block text-sm text-pretty text-stone-600">{body}</span>
      </span>
      <Icon
        name="chevron"
        className="h-5 w-5 text-stone-400 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-brand-700 motion-reduce:transition-none"
      />
    </Link>
  );
}
