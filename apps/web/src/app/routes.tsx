import type { RouteObject } from "react-router-dom";

import { AccountPage } from "../features/auth/AccountPage";
import { LoginPage } from "../features/auth/LoginPage";
import { ResetPasswordPage } from "../features/auth/ResetPasswordPage";
import { AdminLayout } from "../features/admin/AdminLayout";
import { AdminOverviewPage } from "../features/admin/AdminOverviewPage";
import { AuditLogPage } from "../features/admin/AuditLogPage";
import { CouponsPage } from "../features/admin/CouponsPage";
import { NotificationsPage } from "../features/notifications/NotificationsPage";
import { DisputesPage } from "../features/admin/DisputesPage";
import { ReturnsPage } from "../features/admin/ReturnsPage";
import { FlaggedOrdersPage } from "../features/admin/FlaggedOrdersPage";
import { HeldReviewsPage } from "../features/admin/HeldReviewsPage";
import { ModelsPage } from "../features/admin/ModelsPage";
import { SellersPage } from "../features/admin/SellersPage";
import { RequireRole } from "../features/auth/RequireRole";
import { CartPage } from "../features/cart/CartPage";
import { SalesPage } from "../features/admin/SalesPage";
import { SalePage } from "../features/sales/SalePage";
import { SellerAdsPage } from "../features/seller/SellerAdsPage";
import { SellerAnalyticsPage } from "../features/seller/SellerAnalyticsPage";
import { SellerSalesPage } from "../features/seller/SellerSalesPage";
import { CategoriesPage } from "../features/admin/CategoriesPage";
import { CategoryPage } from "../features/catalog/CategoryPage";
import { DealsPage } from "../features/catalog/DealsPage";
import { ProductListPage } from "../features/catalog/ProductListPage";
import { ProductPage } from "../features/catalog/ProductPage";
import { GiftSlipPage, PackingSlipPage, ReceiptPage } from "../features/documents/PrintableDocs";
import { UsersPage } from "../features/admin/UsersPage";
import { AdsPage } from "../features/admin/AdsPage";
import { RiderCashPage } from "../features/admin/RiderCashPage";
import { PickupPointsPage } from "../features/admin/PickupPointsPage";
import { ChatReportsPage } from "../features/admin/ChatReportsPage";
import { MessagesPage } from "../features/chat/MessagesPage";
import { ThreadPage } from "../features/chat/ThreadPage";
import { SearchMissesPage } from "../features/admin/SearchMissesPage";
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
import { RiderTaskPage } from "../features/rider/RiderTaskPage";
import { RiderTasksPage } from "../features/rider/RiderTasksPage";
import { ImportPage } from "../features/seller/ImportPage";
import { NewListingPage } from "../features/seller/NewListingPage";
import { PayoutsPage } from "../features/seller/PayoutsPage";
import { RestockPage } from "../features/seller/RestockPage";
import { SellerDashboardPage } from "../features/seller/SellerDashboardPage";
import { SellerLayout } from "../features/seller/SellerLayout";
import { SellerOrdersPage } from "../features/seller/SellerOrdersPage";
import { SellerQuestionsPage } from "../features/seller/SellerQuestionsPage";
import { SellerReviewsPage } from "../features/seller/SellerReviewsPage";
import { SellerReturnsPage } from "../features/seller/SellerReturnsPage";
import { SellerProductsPage } from "../features/seller/SellerProductsPage";
import { OrdersPage } from "../features/orders/OrdersPage";
import { HomePage } from "../features/storefront/HomePage";
import { NotFoundPage } from "../features/storefront/NotFoundPage";
import { Layout } from "./Layout";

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
        element: (
          <RequireRole roles={["rider"]}>
            <RiderTasksPage />
          </RequireRole>
        ),
      },
      {
        path: "/rider/tasks/:taskId",
        element: (
          <RequireRole roles={["rider"]}>
            <RiderTaskPage />
          </RequireRole>
        ),
      },
      {
        // The seller panel: one set of tabs over every page (ADR 0010).
        path: "/seller",
        element: (
          <RequireRole roles={["seller"]}>
            <SellerLayout />
          </RequireRole>
        ),
        children: [
          { index: true, element: <SellerDashboardPage /> },
          { path: "orders", element: <SellerOrdersPage /> },
          { path: "returns", element: <SellerReturnsPage /> },
          { path: "reviews", element: <SellerReviewsPage /> },
          { path: "questions", element: <SellerQuestionsPage /> },
          { path: "orders/:orderId/slip", element: <PackingSlipPage /> },
          { path: "products", element: <SellerProductsPage /> },
          { path: "products/new", element: <NewListingPage /> },
          { path: "products/import", element: <ImportPage /> },
          { path: "restock", element: <RestockPage /> },
          { path: "payouts", element: <PayoutsPage /> },
          { path: "sales", element: <SellerSalesPage /> },
          { path: "ads", element: <SellerAdsPage /> },
          { path: "analytics", element: <SellerAnalyticsPage /> },
        ],
      },
      {
        // The admin panel: decisions on sellers, disputes and failed deliveries (ADR 0011).
        path: "/admin",
        element: (
          <RequireRole roles={["admin"]}>
            <AdminLayout />
          </RequireRole>
        ),
        children: [
          { index: true, element: <AdminOverviewPage /> },
          { path: "sellers", element: <SellersPage /> },
          { path: "disputes", element: <DisputesPage /> },
          { path: "returns", element: <ReturnsPage /> },
          { path: "flagged", element: <FlaggedOrdersPage /> },
          { path: "reviews", element: <HeldReviewsPage /> },
          { path: "coupons", element: <CouponsPage /> },
          { path: "users", element: <UsersPage /> },
          { path: "ads", element: <AdsPage /> },
          { path: "searches", element: <SearchMissesPage /> },
          { path: "rider-cash", element: <RiderCashPage /> },
          { path: "pickup-points", element: <PickupPointsPage /> },
          { path: "chat-reports", element: <ChatReportsPage /> },
          { path: "sales", element: <SalesPage /> },
          { path: "categories", element: <CategoriesPage /> },
          { path: "audit", element: <AuditLogPage /> },
          { path: "models", element: <ModelsPage /> },
        ],
      },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
];
