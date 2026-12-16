import { useTranslation } from "react-i18next";
import { Outlet } from "react-router-dom";

import { WorkLayout, type WorkNavGroup } from "../../components/WorkLayout";
import { formatNumber } from "../../lib/money";
import { useCurrentUser } from "../auth/api";
import { useSellerDashboard } from "./api";
import { KycCard } from "./KycCard";

/** The seller panel: a grouped menu beside every seller page, and the verification notice. */
export function SellerLayout() {
  const { t, i18n } = useTranslation();
  const { data: user } = useCurrentUser();
  const alerts = useSellerDashboard().data?.restock_alerts ?? 0;
  const status = user?.seller_profile?.verification_status;
  const item = (to: string, label: string, end = false) => ({ to, label: t(label), end });

  const groups: WorkNavGroup[] = [
    { items: [item("/seller", "seller.tabs.overview", true)] },
    {
      label: t("seller.groups.orders"),
      items: [
        item("/seller/orders", "seller.tabs.orders"),
        item("/seller/returns", "seller.tabs.returns"),
      ],
    },
    {
      label: t("seller.groups.shoppers"),
      items: [
        item("/seller/questions", "seller.tabs.questions"),
        item("/seller/reviews", "seller.tabs.reviews"),
      ],
    },
    {
      label: t("seller.groups.catalogue"),
      items: [
        item("/seller/products", "seller.tabs.products"),
        {
          ...item("/seller/restock", "seller.tabs.restock"),
          count: alerts,
          countText: formatNumber(alerts, i18n.language),
          countLabel: t("seller.restock.toRestock"),
        },
      ],
    },
    {
      label: t("seller.groups.grow"),
      items: [
        item("/seller/sales", "seller.tabs.sales"),
        item("/seller/ads", "seller.tabs.ads"),
        item("/seller/analytics", "seller.tabs.analytics"),
      ],
    },
    { label: t("seller.groups.money"), items: [item("/seller/payouts", "seller.tabs.payouts")] },
  ];

  return (
    <WorkLayout navLabel={t("seller.panel")} groups={groups}>
      <div className="space-y-6">
        {status && status !== "verified" && (
          <div className="space-y-4 print:hidden">
            <p className="rounded-xl bg-brand-50 px-4 py-3 text-pretty text-brand-900 ring-1 ring-brand-100 ring-inset">
              {t(`seller.verification.${status}`)}
            </p>
            <KycCard />
          </div>
        )}
        <Outlet />
      </div>
    </WorkLayout>
  );
}
