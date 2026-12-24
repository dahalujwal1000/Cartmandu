import { useState, useEffect, useId } from "react";
import { useTranslation } from "react-i18next";
import { Outlet, NavLink, useLocation } from "react-router-dom";
import { Icon, type IconName } from "../../components/icons";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { Drawer } from "../../components/Drawer";
import { formatNumber } from "../../lib/money";
import { useAdminOverview } from "./api";

/** The admin panel: a grouped menu, each queue showing how many decisions wait in it. */
export function AdminLayout() {
  const { t, i18n } = useTranslation();
  const overview = useAdminOverview().data;
  const small = useMediaQuery("(width < 48rem)", false);
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const uid = useId();
  useEffect(() => setOpen(false), [small, pathname]);
  function item(path: string, key: string, icon: IconName, count?: number) {
    return { path: "/admin" + path, label: t("admin.tabs." + key), icon, count };
  }
  const groups = [
    { label: "", items: [item("", "overview", "home")] },
    {
      label: t("admin.ui.management"),
      items: [
        item("/users", "users", "person"),
        item("/sellers", "sellers", "store", overview?.pending_sellers),
        item("/categories", "categories", "folder"),
        item("/pickup-points", "pickup", "pin"),
      ],
    },
    {
      label: t("admin.ui.delivery"),
      items: [
        item("/orders", "orders", "search"),
        item("/flagged", "flagged", "flag", overview?.flagged_orders),
        item("/returns", "returns", "box", overview?.returns_waiting),
        item("/disputes", "disputes", "shield", overview?.disputes),
        item("/rider-cash", "riderCash", "money"),
        item("/ledger", "ledger", "layers", overview?.ledger_problems),
      ],
    },
    {
      label: t("admin.ui.moderation"),
      items: [
        item("/reviews", "reviews", "star", overview?.held_reviews),
        item("/chat-reports", "chat", "chat", overview?.chat_reports),
        item("/complaints", "complaints", "megaphone", overview?.complaints),
      ],
    },
    {
      label: t("admin.ui.marketing"),
      items: [
        item("/coupons", "coupons", "tag"),
        item("/sales", "sales", "bolt"),
        item("/ads", "ads", "megaphone"),
      ],
    },
    {
      label: t("admin.ui.insights"),
      items: [
        item("/searches", "searches", "search"),
        item("/models", "models", "globe"),
        item("/audit", "audit", "clock"),
      ],
    },
  ];
  const current = groups.flatMap((g) => g.items).find((link) => link.path === pathname);
  const links = (
    <div className="space-y-1 p-1 max-md:p-4">
      {groups.map(({ label, items }, i) => (
        <div key={i}>
          {label && (
            <button
              type="button"
              aria-expanded={!collapsed.includes(label)}
              aria-controls={uid + i}
              onClick={() =>
                setCollapsed((current) =>
                  current.includes(label)
                    ? current.filter((l) => l !== label)
                    : [...current, label],
                )
              }
              className="mb-1 flex min-h-9 w-full items-center justify-between px-3 text-xs font-semibold tracking-wide text-stone-600 uppercase"
            >
              {label}
              <Icon
                name="chevron"
                className={collapsed.includes(label) ? "size-4" : "size-4 rotate-90"}
              />
            </button>
          )}
          <ul id={uid + i} aria-label={label || undefined} hidden={collapsed.includes(label)}>
            {items.map(({ label, path, icon, count }) => (
              <li key={path}>
                <NavLink
                  end
                  onClick={() => setOpen(false)}
                  to={path}
                  className={({ isActive }) =>
                    `flex min-h-11 md:pointer-fine:min-h-9 items-center gap-3 rounded-lg px-3 text-sm ${isActive ? "bg-white font-semibold text-brand-800 ring-1 ring-stone-200 max-md:bg-brand-50" : "text-stone-700 hover:bg-stone-100"}`
                  }
                >
                  <Icon name={icon} className="size-[18px]" />
                  <span>{label}</span>
                  {!!count && (
                    <span className="ml-auto rounded-full bg-brand-800 px-2 text-xs leading-5 font-semibold text-white">
                      {formatNumber(count, i18n.language)}
                      <span className="sr-only"> {t("admin.waiting")}</span>
                    </span>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
  return (
    <div className="md:grid md:grid-cols-[13rem_minmax(0,1fr)] md:gap-6 lg:grid-cols-[14.5rem_minmax(0,1fr)] lg:gap-8">
      <nav
        aria-label={t("admin.panel")}
        className="max-md:mb-4 md:sticky md:top-24 md:max-h-[calc(100dvh-7rem)] md:self-start md:overflow-y-auto md:border-r md:border-stone-200 md:pr-3 md:[scrollbar-width:thin]"
      >
        {small ? (
          <>
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOpen(true)}
              className="surface flex min-h-12 w-full items-center gap-2 px-4 text-sm font-semibold text-brand-800"
            >
              <Icon name="menu" />
              {t("admin.panel")}
              <span className="ml-auto font-normal text-stone-600">{current?.label}</span>
            </button>
            <Drawer open={open} menu title={t("admin.panel")} close={() => setOpen(false)}>
              {links}
            </Drawer>
          </>
        ) : (
          links
        )}
      </nav>
      <div className="min-w-0">
        <Outlet />
      </div>
    </div>
  );
}
