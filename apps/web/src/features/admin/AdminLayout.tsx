import { useTranslation } from "react-i18next";
import { NavLink, Outlet } from "react-router-dom";

import { formatNumber } from "../../lib/money";
import { useAdminOverview } from "./api";

/** The admin panel: one row of tabs, each queue showing how many decisions wait in it. */
export function AdminLayout() {
  const { t, i18n } = useTranslation();
  const overview = useAdminOverview().data;
  const tabs = [
    { to: "/admin", label: "admin.tabs.overview", end: true, count: undefined },
    {
      to: "/admin/sellers",
      label: "admin.tabs.sellers",
      end: false,
      count: overview?.pending_sellers,
    },
    { to: "/admin/disputes", label: "admin.tabs.disputes", end: false, count: overview?.disputes },
    {
      to: "/admin/returns",
      label: "admin.tabs.returns",
      end: false,
      count: overview?.returns_waiting,
    },
    {
      to: "/admin/flagged",
      label: "admin.tabs.flagged",
      end: false,
      count: overview?.flagged_orders,
    },
    {
      to: "/admin/reviews",
      label: "admin.tabs.reviews",
      end: false,
      count: overview?.held_reviews,
    },
    { to: "/admin/coupons", label: "admin.tabs.coupons", end: false, count: undefined },
    { to: "/admin/users", label: "admin.tabs.users", end: false, count: undefined },
    { to: "/admin/ads", label: "admin.tabs.ads", end: false, count: undefined },
    { to: "/admin/searches", label: "admin.tabs.searches", end: false, count: undefined },
    { to: "/admin/rider-cash", label: "admin.tabs.riderCash", end: false, count: undefined },
    { to: "/admin/pickup-points", label: "admin.tabs.pickup", end: false, count: undefined },
    { to: "/admin/chat-reports", label: "admin.tabs.chat", end: false, count: undefined },
    { to: "/admin/sales", label: "admin.tabs.sales", end: false, count: undefined },
    { to: "/admin/categories", label: "admin.tabs.categories", end: false, count: undefined },
    { to: "/admin/audit", label: "admin.tabs.audit", end: false, count: undefined },
    { to: "/admin/models", label: "admin.tabs.models", end: false, count: undefined },
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Phones scroll the tabs sideways rather than wrapping them onto two rows. */}
      <nav aria-label={t("admin.panel")} className="-mx-4 overflow-x-auto px-4">
        <ul className="flex min-w-max gap-1 border-b border-stone-200">
          {tabs.map((tab) => (
            <li key={tab.to}>
              <NavLink
                to={tab.to}
                end={tab.end}
                className={({ isActive }) =>
                  `-mb-px inline-flex min-h-11 items-center gap-2 border-b-2 px-3 text-[0.95rem] font-semibold transition-colors ${
                    isActive
                      ? "border-brand-700 text-brand-800"
                      : "border-transparent text-stone-600 hover:border-stone-300 hover:text-stone-900"
                  }`
                }
              >
                {t(tab.label)}
                {tab.count ? (
                  <span className="money rounded-full bg-brand-700 px-2 py-0.5 text-xs text-white">
                    {formatNumber(tab.count, i18n.language)}
                    <span className="sr-only"> {t("admin.waiting")}</span>
                  </span>
                ) : null}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <Outlet />
    </div>
  );
}
