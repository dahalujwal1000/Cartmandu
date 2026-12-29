import type { RouteObject } from "react-router-dom";

import { RequireRole } from "../features/auth/RequireRole";
import { CartPage } from "../features/cart/CartPage";
import { CategoriesPage } from "../features/catalog/CategoriesPage";
import { CategoryPage } from "../features/catalog/CategoryPage";
import { DealsPage } from "../features/catalog/DealsPage";
import { ProductListPage } from "../features/catalog/ProductListPage";
import { ProductPage } from "../features/catalog/ProductPage";
import { SalePage } from "../features/sales/SalePage";
import { ShopPage } from "../features/shops/ShopPage";
import { HomePage } from "../features/storefront/HomePage";
import { NotFoundPage } from "../features/storefront/NotFoundPage";
import { admin, buying, gifts, mine, papers, rider, seller, site } from "./laterPages";
import { Layout } from "./Layout";
import { LoadFailed } from "./lazyPages";

export const routes: RouteObject[] = [
  {
    element: <Layout />,
    children: [
      {
        errorElement: <LoadFailed />,
        children: [
          { path: "/", element: <HomePage /> },
          { path: "/products", element: <ProductListPage /> },
          { path: "/deals", element: <DealsPage /> },
          { path: "/categories", element: <CategoriesPage /> },
          { path: "/c/:slug", element: <CategoryPage /> },
          { path: "/sale/:slug", element: <SalePage /> },
          { path: "/products/:slug", element: <ProductPage /> },
          { path: "/shops/:slug", element: <ShopPage /> },
          { path: "/cart", element: <CartPage /> },
          // From here on, pages come when they are opened (laterPages.ts).
          { path: "/gifts", element: gifts("GiftsNowPage") },
          { path: "/gifts/:festival", element: gifts("GiftPage") },
          { path: "/about", element: site("AboutPage") },
          { path: "/app", element: site("GetAppPage") },
          { path: "/help", element: site("HelpPage") },
          { path: "/returns-policy", element: site("ReturnsPolicyPage") },
          { path: "/terms", element: site("TermsPage") },
          { path: "/privacy", element: site("PrivacyPage") },
          { path: "/ad-choices", element: site("AdChoicesPage") },
          { path: "/contact", element: site("ContactPage") },
          // Open to guests (guest checkout); signed-in non-buyers see an explanation.
          { path: "/checkout", element: buying("CheckoutPage") },
          // Gateways send the buyer back here; the page confirms the payment with the API.
          { path: "/checkout/payment/:paymentId", element: buying("PaymentReturnPage") },
          // Stand-in gateway for mock mode (development and tests only).
          { path: "/pay/mock", element: buying("MockPayPage") },
          // Buyers see their orders; guests see orders placed from this browser.
          { path: "/orders", element: mine("OrdersPage") },
          { path: "/orders/:orderId", element: mine("OrderPage") },
          { path: "/track", element: mine("TrackPage") },
          { path: "/complaints", element: mine("ComplaintsPage") },
          { path: "/orders/:orderId/receipt", element: papers("ReceiptPage") },
          { path: "/orders/:orderId/gift-slip", element: papers("GiftSlipPage") },
          {
            path: "/wishlist",
            element: <RequireRole roles={["buyer"]}>{mine("WishlistPage")}</RequireRole>,
          },
          { path: "/login", element: mine("LoginPage") },
          { path: "/register", element: mine("LoginPage") },
          { path: "/reset-password", element: mine("ResetPasswordPage") },
          {
            path: "/messages",
            element: <RequireRole roles={["buyer", "seller"]}>{mine("MessagesPage")}</RequireRole>,
          },
          {
            path: "/messages/:threadId",
            element: <RequireRole roles={["buyer", "seller"]}>{mine("ThreadPage")}</RequireRole>,
          },
          {
            path: "/notifications",
            element: (
              <RequireRole roles={["buyer", "seller"]}>{mine("NotificationsPage")}</RequireRole>
            ),
          },
          { path: "/account", element: <RequireRole>{mine("AccountPage")}</RequireRole> },
          {
            path: "/rider",
            element: <RequireRole roles={["rider"]}>{rider("RiderTasksPage")}</RequireRole>,
          },
          {
            path: "/rider/tasks/:taskId",
            element: <RequireRole roles={["rider"]}>{rider("RiderTaskPage")}</RequireRole>,
          },
          {
            // The seller panel: one set of tabs over every page (ADR 0010).
            path: "/seller",
            element: <RequireRole roles={["seller"]}>{seller("SellerLayout")}</RequireRole>,
            children: [
              { index: true, element: seller("SellerDashboardPage") },
              { path: "orders", element: seller("SellerOrdersPage") },
              { path: "returns", element: seller("SellerReturnsPage") },
              { path: "reviews", element: seller("SellerReviewsPage") },
              { path: "questions", element: seller("SellerQuestionsPage") },
              { path: "orders/:orderId/slip", element: papers("PackingSlipPage") },
              { path: "products", element: seller("SellerProductsPage") },
              { path: "products/new", element: seller("NewListingPage") },
              { path: "products/sell/:slug", element: seller("SellTooPage") },
              { path: "products/import", element: seller("ImportPage") },
              { path: "restock", element: seller("RestockPage") },
              { path: "payouts", element: seller("PayoutsPage") },
              { path: "sales", element: seller("SellerSalesPage") },
              { path: "ads", element: seller("SellerAdsPage") },
              { path: "analytics", element: seller("SellerAnalyticsPage") },
            ],
          },
          {
            // The admin panel: decisions on sellers, disputes and failed deliveries (ADR 0011).
            path: "/admin",
            element: <RequireRole roles={["admin"]}>{admin("AdminLayout")}</RequireRole>,
            children: [
              { index: true, element: admin("AdminOverviewPage") },
              { path: "sellers", element: admin("SellersPage") },
              { path: "orders", element: admin("OrdersPage") },
              { path: "disputes", element: admin("DisputesPage") },
              { path: "returns", element: admin("ReturnsPage") },
              { path: "flagged", element: admin("FlaggedOrdersPage") },
              { path: "reviews", element: admin("HeldReviewsPage") },
              { path: "coupons", element: admin("CouponsPage") },
              { path: "users", element: admin("UsersPage") },
              { path: "ads", element: admin("AdsPage") },
              { path: "searches", element: admin("SearchMissesPage") },
              { path: "rider-cash", element: admin("RiderCashPage") },
              { path: "ledger", element: admin("LedgerPage") },
              { path: "pickup-points", element: admin("PickupPointsPage") },
              { path: "chat-reports", element: admin("ChatReportsPage") },
              { path: "complaints", element: admin("ComplaintsPage") },
              { path: "sales", element: admin("SalesPage") },
              { path: "categories", element: admin("CategoriesPage") },
              { path: "audit", element: admin("AuditLogPage") },
              { path: "models", element: admin("ModelsPage") },
            ],
          },
          { path: "*", element: <NotFoundPage /> },
        ],
      },
    ],
  },
];
