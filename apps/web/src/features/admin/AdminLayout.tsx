import { useTranslation } from "react-i18next";
import { Outlet } from "react-router-dom";

import { WorkLayout, type WorkNavGroup, type WorkNavItem } from "../../components/WorkLayout";
import { formatNumber } from "../../lib/money";
import { useAdminOverview } from "./api";

/** The admin panel: a grouped menu, each queue showing how many decisions wait in it. */
export function AdminLayout() {
  const { t, i18n } = useTranslation();
  const overview = useAdminOverview().data;
  const item = (to: string, label: string, count?: number, end = false): WorkNavItem => ({
    to,
    label: t(label),
    end,
    count,
    countText: count ? formatNumber(count, i18n.language) : undefined,
    countLabel: t("admin.waiting"),
  });

  const groups: WorkNavGroup[] = [
    { items: [item("/admin", "admin.tabs.overview", undefined, true)] },
    {
      label: t("admin.groups.decisions"),
      items: [
        item("/admin/sellers", "admin.tabs.sellers", overview?.pending_sellers),
        item("/admin/disputes", "admin.tabs.disputes", overview?.disputes),
        item("/admin/returns", "admin.tabs.returns", overview?.returns_waiting),
        item("/admin/flagged", "admin.tabs.flagged", overview?.flagged_orders),
        item("/admin/reviews", "admin.tabs.reviews", overview?.held_reviews),
        item("/admin/chat-reports", "admin.tabs.chat"),
      ],
    },
    {
      label: t("admin.groups.marketplace"),
      items: [
        item("/admin/categories", "admin.tabs.categories"),
        item("/admin/searches", "admin.tabs.searches"),
        item("/admin/coupons", "admin.tabs.coupons"),
        item("/admin/sales", "admin.tabs.sales"),
        item("/admin/ads", "admin.tabs.ads"),
      ],
    },
    {
      label: t("admin.groups.operations"),
      items: [
        item("/admin/users", "admin.tabs.users"),
        item("/admin/rider-cash", "admin.tabs.riderCash"),
        item("/admin/pickup-points", "admin.tabs.pickup"),
      ],
    },
    {
      label: t("admin.groups.records"),
      items: [item("/admin/audit", "admin.tabs.audit"), item("/admin/models", "admin.tabs.models")],
    },
  ];

  return (
    <WorkLayout navLabel={t("admin.panel")} groups={groups}>
      <Outlet />
    </WorkLayout>
  );
}
