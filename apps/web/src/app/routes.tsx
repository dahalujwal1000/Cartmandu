import type { RouteObject } from "react-router-dom";

import { AccountPage } from "../features/auth/AccountPage";
import { LoginPage } from "../features/auth/LoginPage";
import { ResetPasswordPage } from "../features/auth/ResetPasswordPage";
import { NotificationsPage } from "../features/notifications/NotificationsPage";
import { RequireRole } from "../features/auth/RequireRole";
import { CartPage } from "../features/cart/CartPage";
import { SalePage } from "../features/sales/SalePage";
import { CategoryPage } from "../features/catalog/CategoryPage";
import { DealsPage } from "../features/catalog/DealsPage";
import { ProductListPage } from "../features/catalog/ProductListPage";
import { ProductPage } from "../features/catalog/ProductPage";
import { GiftSlipPage, PackingSlipPage, ReceiptPage } from "../features/documents/PrintableDocs";
import { MessagesPage } from "../features/chat/MessagesPage";
import { ThreadPage } from "../features/chat/ThreadPage";
import { ShopPage } from "../features/shops/ShopPage";
import { WishlistPage } from "../features/wishlist/WishlistPage";
import {
  ContactPage,
  HelpPage,
  PrivacyPage,
  ReturnsPolicyPage,
  AdChoicesPage,
  TermsPage,
} from "../features/site/PolicyPages";
import { AboutPage } from "../features/site/AboutPage";
import { CheckoutPage } from "../features/checkout/CheckoutPage";
import { MockPayPage } from "../features/payments/MockPayPage";
import { PaymentReturnPage } from "../features/payments/PaymentReturnPage";
import { OrderPage } from "../features/orders/OrderPage";
import { OrdersPage } from "../features/orders/OrdersPage";
import { HomePage } from "../features/storefront/HomePage";
import { NotFoundPage } from "../features/storefront/NotFoundPage";
import { Layout } from "./Layout";
import { LoadFailed, lazyPages } from "./lazyPages";

// Shoppers never open these, so their code is not part of what the shop downloads.
const seller = lazyPages(() => import("../features/seller/pages"));
const admin = lazyPages(() => import("../features/admin/pages"));
const rider = lazyPages(() => import("../features/rider/pages"));

export const routes: RouteObject[] = [
  {
    element: <Layout />,
    children: [
      { path: "/", element: <HomePage /> },
      { path: "/products", element: <ProductListPage /> },
      { path: "/deals", element: <DealsPage /> },
      { path: "/c/:slug", element: <CategoryPage /> },
      { path: "/sale/:slug", element: <SalePage /> },
      { path: "/products/:slug", element: <ProductPage /> },
      { path: "/shops/:slug", element: <ShopPage /> },
      { path: "/about", element: <AboutPage /> },
      { path: "/help", element: <HelpPage /> },
      { path: "/returns-policy", element: <ReturnsPolicyPage /> },
      { path: "/terms", element: <TermsPage /> },
      { path: "/privacy", element: <PrivacyPage /> },
      { path: "/ad-choices", element: <AdChoicesPage /> },
      { path: "/contact", element: <ContactPage /> },
      { path: "/cart", element: <CartPage /> },
      // Open to guests (guest checkout); signed-in non-buyers see an explanation.
      { path: "/checkout", element: <CheckoutPage /> },
      // Gateways send the buyer back here; the page confirms the payment with the API.
      { path: "/checkout/payment/:paymentId", element: <PaymentReturnPage /> },
      // Stand-in gateway for mock mode (development and tests only).
      { path: "/pay/mock", element: <MockPayPage /> },
      // Buyers see their orders; guests see orders placed from this browser.
      { path: "/orders", element: <OrdersPage /> },
      { path: "/orders/:orderId", element: <OrderPage /> },
      { path: "/orders/:orderId/receipt", element: <ReceiptPage /> },
      { path: "/orders/:orderId/gift-slip", element: <GiftSlipPage /> },
      {
        path: "/wishlist",
        element: (
          <RequireRole roles={["buyer"]}>
            <WishlistPage />
          </RequireRole>
        ),
      },
      { path: "/login", element: <LoginPage /> },
      { path: "/register", element: <LoginPage /> },
      { path: "/reset-password", element: <ResetPasswordPage /> },
      {
        path: "/messages",
        element: (
          <RequireRole roles={["buyer", "seller"]}>
            <MessagesPage />
          </RequireRole>
        ),
      },
      {
        path: "/messages/:threadId",
        element: (
          <RequireRole roles={["buyer", "seller"]}>
            <ThreadPage />
          </RequireRole>
        ),
      },
      {
        path: "/notifications",
        element: (
          <RequireRole roles={["buyer", "seller"]}>
            <NotificationsPage />
          </RequireRole>
        ),
      },
      {
        path: "/account",
        element: (
          <RequireRole>
            <AccountPage />
          </RequireRole>
        ),
      },
      {
        path: "/rider",
        errorElement: <LoadFailed />,
        element: <RequireRole roles={["rider"]}>{rider("RiderTasksPage")}</RequireRole>,
      },
      {
        path: "/rider/tasks/:taskId",
        errorElement: <LoadFailed />,
        element: <RequireRole roles={["rider"]}>{rider("RiderTaskPage")}</RequireRole>,
      },
      {
        // The seller panel: one set of tabs over every page (ADR 0010).
        path: "/seller",
        errorElement: <LoadFailed />,
        element: <RequireRole roles={["seller"]}>{seller("SellerLayout")}</RequireRole>,
        children: [
          { index: true, element: seller("SellerDashboardPage") },
          { path: "orders", element: seller("SellerOrdersPage") },
          { path: "returns", element: seller("SellerReturnsPage") },
          { path: "reviews", element: seller("SellerReviewsPage") },
          { path: "questions", element: seller("SellerQuestionsPage") },
          { path: "orders/:orderId/slip", element: <PackingSlipPage /> },
          { path: "products", element: seller("SellerProductsPage") },
          { path: "products/new", element: seller("NewListingPage") },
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
        errorElement: <LoadFailed />,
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
          { path: "pickup-points", element: admin("PickupPointsPage") },
          { path: "chat-reports", element: admin("ChatReportsPage") },
          { path: "sales", element: admin("SalesPage") },
          { path: "categories", element: admin("CategoriesPage") },
          { path: "audit", element: admin("AuditLogPage") },
          { path: "models", element: admin("ModelsPage") },
        ],
      },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
];
