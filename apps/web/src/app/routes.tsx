import type { RouteObject } from "react-router-dom";

import { AccountPage } from "../features/auth/AccountPage";
import { LoginPage } from "../features/auth/LoginPage";
import { RegisterPage } from "../features/auth/RegisterPage";
import { RequireRole } from "../features/auth/RequireRole";
import { CartPage } from "../features/cart/CartPage";
import { ProductListPage } from "../features/catalog/ProductListPage";
import { ProductPage } from "../features/catalog/ProductPage";
import { CheckoutPage } from "../features/checkout/CheckoutPage";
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
      { path: "*", element: <NotFoundPage /> },
    ],
  },
];
