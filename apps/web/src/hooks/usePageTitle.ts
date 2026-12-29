import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useLocation } from "react-router-dom";

const SITE = "Cartmandu";

// A page that names itself (a product, a shop, an order) claims its path, so the default
// title from the route does not overwrite it. Child effects run before the layout's.
let claimed: string | null = null;

/** Sets the browser tab title to "<title> · Cartmandu" (M9). `undefined` while data loads. */
export function usePageTitle(title: string | undefined) {
  const { pathname } = useLocation();
  useEffect(() => {
    if (!title) return;
    claimed = pathname;
    document.title = `${title} · ${SITE}`;
    return () => {
      if (claimed === pathname) claimed = null;
    };
  }, [title, pathname]);
}

// Route prefix -> title key, longest first. Pages with data of their own call usePageTitle.
const DEFAULTS: [string, string][] = [
  ["/seller/orders", "seller.tabs.orders"],
  ["/seller/products", "seller.tabs.products"],
  ["/seller/sales", "seller.sales.title"],
  ["/seller/payouts", "seller.tabs.payouts"],
  ["/seller/restock", "seller.tabs.restock"],
  ["/seller/returns", "seller.tabs.returns"],
  ["/seller/reviews", "seller.tabs.reviews"],
  ["/seller/questions", "seller.tabs.questions"],
  ["/seller/ads", "seller.tabs.ads"],
  ["/seller/analytics", "seller.tabs.analytics"],
  ["/seller", "seller.panel"],
  ["/admin/sellers", "admin.tabs.sellers"],
  ["/admin/disputes", "admin.tabs.disputes"],
  ["/admin/flagged", "admin.tabs.flagged"],
  ["/admin/audit", "admin.tabs.audit"],
  ["/admin/coupons", "admin.tabs.coupons"],
  ["/admin/reviews", "admin.tabs.reviews"],
  ["/admin/models", "admin.tabs.models"],
  ["/admin/returns", "admin.tabs.returns"],
  ["/admin/users", "admin.tabs.users"],
  ["/admin/ads", "admin.tabs.ads"],
  ["/admin/searches", "admin.tabs.searches"],
  ["/admin/rider-cash", "admin.tabs.riderCash"],
  ["/admin/sales", "admin.sales.title"],
  ["/admin/categories", "admin.categories.title"],
  ["/admin/orders", "admin.tabs.orders"],
  ["/admin/pickup-points", "admin.tabs.pickup"],
  ["/admin/chat-reports", "admin.tabs.chat"],
  ["/admin/complaints", "admin.tabs.complaints"],
  ["/admin", "admin.panel"],
  ["/rider", "rider.title"],
  ["/products", "catalog.allProducts"],
  ["/categories", "nav.allCategories"],
  ["/deals", "deals.title"],
  ["/cart", "cart.title"],
  ["/checkout", "checkout.title"],
  ["/orders", "orders.title"],
  ["/wishlist", "wishlist.title"],
  ["/messages", "chat.title"],
  ["/notifications", "notifications.title"],
  ["/account", "account.title"],
  ["/login", "auth.login.title"],
  ["/register", "auth.register.title"],
  ["/reset-password", "auth.reset.title"],
  ["/about", "site.about.title"],
  ["/app", "site.app.title"],
  ["/help", "site.help.title"],
  ["/returns-policy", "site.returns.title"],
  ["/terms", "site.terms.title"],
  ["/privacy", "site.privacy.title"],
  ["/ad-choices", "site.adChoices.title"],
  ["/contact", "site.contact.title"],
];

/** In the layout: a title for every page from its route, unless the page set its own. */
export function useRouteTitle() {
  const { pathname } = useLocation();
  const { t, i18n } = useTranslation();
  useEffect(() => {
    if (claimed === pathname) return;
    const match = DEFAULTS.find(
      ([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`),
    );
    document.title = match ? `${t(match[1])} · ${SITE}` : SITE;
  }, [pathname, t, i18n.language]);
}
