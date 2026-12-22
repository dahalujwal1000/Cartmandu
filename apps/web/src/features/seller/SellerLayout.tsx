import { useTranslation } from "react-i18next";
import { Outlet } from "react-router-dom";

import type { IconName } from "../../components/icons";
import { WorkLayout, type WorkNavGroup } from "../../components/WorkLayout";
import { formatNumber } from "../../lib/money";
import { useCurrentUser } from "../auth/api";
import { useSellerDashboard } from "./api";
import { KycCard } from "./KycCard";

/** The seller panel: a grouped menu beside every seller page, and the verification notice. */
export function SellerLayout() {
  const { t, i18n } = useTranslation();
  const { data: user } = useCurrentUser();
  const dashboard = useSellerDashboard().data;
  const status = user?.seller_profile?.verification_status;
  const item = (to: string, label: string, icon: IconName, end = false) => ({
    to,
    icon,
    label: t(label),
    end,
  });

  const counted = (link: ReturnType<typeof item>, count: number | undefined, words: string) => ({
    ...link,
    count: count ?? 0,
    countText: formatNumber(count ?? 0, i18n.language),
    countLabel: t(words),
  });
  // A missing count only hides its badge; it must never take the whole panel down.
  const queues = dashboard?.orders;
  const toShip = queues && queues.to_ship + queues.failed_delivery;

  const groups: WorkNavGroup[] = [
    { items: [item("/seller", "seller.tabs.overview", "home", true)] },
    {
      label: t("seller.groups.orders"),
      items: [
        counted(item("/seller/orders", "seller.tabs.orders", "box"), toShip, "seller.toShipCount"),
        counted(
          item("/seller/returns", "seller.tabs.returns", "undo"),
          dashboard?.returns_waiting,
          "seller.toDecideCount",
        ),
      ],
    },
    {
      label: t("seller.groups.shoppers"),
      items: [
        counted(
          item("/seller/questions", "seller.tabs.questions", "chat"),
          dashboard?.unanswered_questions,
          "seller.toAnswerCount",
        ),
        item("/seller/reviews", "seller.tabs.reviews", "star"),
      ],
    },
    {
      label: t("seller.groups.catalogue"),
      items: [
        item("/seller/products", "seller.tabs.products", "layers"),
        counted(
          item("/seller/restock", "seller.tabs.restock", "bolt"),
          dashboard?.restock_alerts,
          "seller.restock.toRestock",
        ),
      ],
    },
    {
      label: t("seller.groups.grow"),
      items: [
        item("/seller/sales", "seller.tabs.sales", "tag"),
        item("/seller/ads", "seller.tabs.ads", "megaphone"),
        item("/seller/analytics", "seller.tabs.analytics", "chart"),
      ],
    },
    {
      label: t("seller.groups.money"),
      items: [item("/seller/payouts", "seller.tabs.payouts", "money")],
    },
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
