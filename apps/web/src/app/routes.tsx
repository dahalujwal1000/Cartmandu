import type { RouteObject } from "react-router-dom";

import { AccountPage } from "../features/auth/AccountPage";
import { LoginPage } from "../features/auth/LoginPage";
import { RegisterPage } from "../features/auth/RegisterPage";
import { RequireRole } from "../features/auth/RequireRole";
import { CartPage } from "../features/cart/CartPage";
import { ProductListPage } from "../features/catalog/ProductListPage";
import { ProductPage } from "../features/catalog/ProductPage";
import { CheckoutPage } from "../features/checkout/CheckoutPage";
import { MockPayPage } from "../features/payments/MockPayPage";
import { PaymentReturnPage } from "../features/payments/PaymentReturnPage";
import { OrderPage } from "../features/orders/OrderPage";
import { RiderTaskPage } from "../features/rider/RiderTaskPage";
import { RiderTasksPage } from "../features/rider/RiderTasksPage";
import { ImportPage } from "../features/seller/ImportPage";
import { NewListingPage } from "../features/seller/NewListingPage";
import { PayoutsPage } from "../features/seller/PayoutsPage";
import { SellerDashboardPage } from "../features/seller/SellerDashboardPage";
import { SellerLayout } from "../features/seller/SellerLayout";
import { SellerOrdersPage } from "../features/seller/SellerOrdersPage";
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
      { path: "/products/:slug", element: <ProductPage /> },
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
      { path: "/login", element: <LoginPage /> },
      { path: "/register", element: <RegisterPage /> },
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
          { path: "products", element: <SellerProductsPage /> },
          { path: "products/new", element: <NewListingPage /> },
          { path: "products/import", element: <ImportPage /> },
          { path: "payouts", element: <PayoutsPage /> },
        ],
      },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
];
