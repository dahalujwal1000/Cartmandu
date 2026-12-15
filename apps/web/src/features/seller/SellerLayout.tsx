import { useTranslation } from "react-i18next";
import { NavLink, Outlet } from "react-router-dom";

import { formatNumber } from "../../lib/money";
import { useCurrentUser } from "../auth/api";
import { useSellerDashboard } from "./api";
import { KycCard } from "./KycCard";

const TABS = [
  { to: "/seller", label: "seller.tabs.overview", end: true },
  { to: "/seller/orders", label: "seller.tabs.orders", end: false },
  { to: "/seller/returns", label: "seller.tabs.returns", end: false },
  { to: "/seller/reviews", label: "seller.tabs.reviews", end: false },
  { to: "/seller/questions", label: "seller.tabs.questions", end: false },
  { to: "/seller/products", label: "seller.tabs.products", end: false },
  { to: "/seller/restock", label: "seller.tabs.restock", end: false },
  { to: "/seller/payouts", label: "seller.tabs.payouts", end: false },
  { to: "/seller/sales", label: "seller.tabs.sales", end: false },
  { to: "/seller/ads", label: "seller.tabs.ads", end: false },
  { to: "/seller/analytics", label: "seller.tabs.analytics", end: false },
];

/** The seller panel: one row of tabs over every seller page, and the verification notice. */
export function SellerLayout() {
  const { t, i18n } = useTranslation();
  const { data: user } = useCurrentUser();
  const alerts = useSellerDashboard().data?.restock_alerts ?? 0;
  const status = user?.seller_profile?.verification_status;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Phones scroll the tabs sideways rather than wrapping them onto two rows. */}
      <nav aria-label={t("seller.panel")} className="-mx-4 overflow-x-auto px-4 print:hidden">
        <ul className="flex min-w-max gap-1 border-b border-stone-200">
          {TABS.map((tab) => (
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
                {tab.to === "/seller/restock" && alerts > 0 ? (
                  <span className="money rounded-full bg-brand-700 px-2 py-0.5 text-xs text-white">
                    {formatNumber(alerts, i18n.language)}
                    <span className="sr-only"> {t("seller.restock.toRestock")}</span>
                  </span>
                ) : null}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      {status && status !== "verified" && (
        <>
          <p className="rounded-xl bg-brand-50 px-4 py-3 text-pretty text-brand-900 print:hidden">
            {t(`seller.verification.${status}`)}
          </p>
          <KycCard />
        </>
      )}
      <Outlet />
    </div>
  );
}
