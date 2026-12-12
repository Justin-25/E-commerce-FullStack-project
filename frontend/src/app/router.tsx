import type { ReactNode } from "react";
import { createBrowserRouter, Navigate, type RouteObject } from "react-router";
import { RequireAdmin, RequireAuth, RequireSeller } from "@/auth/guards";
import { AccountLayout } from "@/components/layout/AccountLayout";
import { AuthLayout } from "@/components/layout/AuthLayout";
import { CheckoutLayout } from "@/components/layout/CheckoutLayout";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { OnboardingLayout } from "@/components/layout/OnboardingLayout";
import { StoreLayout } from "@/components/layout/StoreLayout";
import { TwoStepRedirect } from "@/pages/auth/TwoStepRedirect";
import HomePage from "@/pages/home/HomePage";
import { InfoPage } from "@/pages/InfoPage";
import NotFoundPage from "@/pages/NotFoundPage";
import { Placeholder } from "@/pages/Placeholder";
import { Root } from "./Root";

/**
 * Every page of the design, with the addresses the backend already sends in emails and AI answers (/products/:id,
 * /orders/:ref, /reset-password, /checkout/payment, /seller/orders/:id, /admin/approvals/:id, …). Pages a later
 * milestone builds are placeholders for now. /orders/:ref takes an order id (emails) or a number like VD-21458 (AI).
 * Guards sit outside the dashboard layouts, so a shopper never sees the Seller Center sidebar flash.
 */
const dash = (path: string, title: string, milestone: string): RouteObject => ({ path, handle: { title }, element: <Placeholder title={title} milestone={milestone} headingInLayout /> });
/** A page loaded only when it is opened (its own small file), e.g. the sign-in pages most visitors never see. */
const lazyPage = (path: string, load: () => Promise<{ default: () => ReactNode }>): RouteObject => ({ path, lazy: async () => ({ Component: (await load()).default }) });

// The UI kit (/dev/ui) is for comparing components with Figma: in `npm run dev`, and in builds made with
// VITE_SHOW_UI_KIT=true (the end-to-end tests). It's a separate file, so the real site never downloads it.
const showUiKit = import.meta.env.DEV || import.meta.env.VITE_SHOW_UI_KIT === "true";

const routes: RouteObject[] = [
  {
    element: <Root />,
    children: [
      {
        element: <StoreLayout />,
        children: [
          // In the first download (not lazy): it's the page most visits start on.
          { path: "/", element: <HomePage /> },
          lazyPage("/search", () => import("@/pages/search/SearchPage")),
          lazyPage("/products/:id", () => import("@/pages/product/ProductPage")),
          lazyPage("/stores/:slug", () => import("@/pages/store/StorePage")),
          lazyPage("/cart", () => import("@/pages/cart/CartPage")),
          // From price-drop emails, signed in or not.
          lazyPage("/unsubscribe", () => import("@/pages/UnsubscribePage")),
          // Real pages (Google needs both to publish "Continue with Google"); loaded only when opened.
          lazyPage("/info/privacy", () => import("@/pages/legal/PrivacyPage")),
          lazyPage("/info/terms", () => import("@/pages/legal/TermsPage")),
          { path: "/info/:topic", element: <InfoPage /> },
          {
            element: <RequireAuth />,
            children: [
              {
                element: <AccountLayout />,
                children: [
                  lazyPage("/wishlist", () => import("@/pages/wishlist/WishlistPage")),
                  lazyPage("/orders", () => import("@/pages/orders/OrdersPage")),
                  lazyPage("/account", () => import("@/pages/account/AccountPage")),
                  lazyPage("/account/security", () => import("@/pages/account/security/SecurityPage")),
                  lazyPage("/account/security/two-step", () => import("@/pages/account/security/TwoStepPage")),
                  lazyPage("/account/addresses", () => import("@/pages/account/addresses/AddressesPage")),
                  lazyPage("/account/addresses/new", () => import("@/pages/account/addresses/AddressFormPage")),
                  lazyPage("/account/addresses/:id/edit", () => import("@/pages/account/addresses/AddressFormPage"))
                ]
              },
              // Figma's Order Tracking is a full-width page (no account menu beside it).
              lazyPage("/orders/:ref", () => import("@/pages/orders/OrderPage"))
            ]
          },
          { path: "*", element: <NotFoundPage /> }
        ]
      },
      {
        element: <AuthLayout />,
        children: [
          lazyPage("/sign-in", () => import("@/pages/auth/SignInPage")),
          lazyPage("/sign-up", () => import("@/pages/auth/SignUpPage")),
          lazyPage("/verify-email", () => import("@/pages/auth/VerifyEmailPage")),
          { path: "/two-step", element: <TwoStepRedirect /> },
          lazyPage("/forgot-password", () => import("@/pages/auth/ForgotPasswordPage")),
          lazyPage("/reset-password", () => import("@/pages/auth/ResetPasswordPage")),
          // Opened from Support's email, signed out (so not behind sign-in). The address stays: emails already link to it.
          lazyPage("/account/two-step-reset", () => import("@/pages/auth/TwoStepResetPage"))
        ]
      },
      {
        element: (
          <RequireAuth>
            <CheckoutLayout />
          </RequireAuth>
        ),
        children: [lazyPage("/checkout", () => import("@/pages/checkout/CheckoutPage")), lazyPage("/checkout/payment", () => import("@/pages/checkout/PaymentPage"))]
      },
      {
        element: (
          <RequireAuth>
            <OnboardingLayout />
          </RequireAuth>
        ),
        children: [lazyPage("/seller/onboarding", () => import("@/pages/seller/onboarding/OnboardingPage"))]
      },
      {
        element: (
          <RequireSeller>
            <DashboardLayout area="seller" />
          </RequireSeller>
        ),
        children: [
          { ...lazyPage("/seller", () => import("@/pages/seller/dashboard/DashboardPage")), handle: { title: "Dashboard" } },
          { ...lazyPage("/seller/products", () => import("@/pages/seller/products/ProductsPage")), handle: { title: "Products" } },
          { ...lazyPage("/seller/products/new", () => import("@/pages/seller/products/ProductFormPage")), handle: { title: "Add product" } },
          { ...lazyPage("/seller/products/:id", () => import("@/pages/seller/products/ProductFormPage")), handle: { title: "Edit product" } },
          { ...lazyPage("/seller/orders", () => import("@/pages/seller/orders/OrdersPage")), handle: { title: "Orders" } },
          { ...lazyPage("/seller/orders/:id", () => import("@/pages/seller/orders/OrderPage")), handle: { title: "Order" } },
          { ...lazyPage("/seller/payouts", () => import("@/pages/seller/payouts/PayoutsPage")), handle: { title: "Payouts" } },
          { ...lazyPage("/seller/store", () => import("@/pages/seller/store/StoreSettingsPage")), handle: { title: "Store settings" } }
        ]
      },
      {
        // What each admin may do depends on their admin roles (Support, Finance, Moderation): the API checks that.
        element: (
          <RequireAdmin>
            <DashboardLayout area="admin" />
          </RequireAdmin>
        ),
        children: [
          { ...lazyPage("/admin", () => import("@/pages/admin/dashboard/AdminDashboardPage")), handle: { title: "Marketplace overview" } },
          // One page: the queue, with the application beside it on wide screens (the emails link to /:id).
          { ...lazyPage("/admin/approvals/:id?", () => import("@/pages/admin/approvals/ApprovalsPage")), handle: { title: "Seller approvals" } },
          // The menu's "Payouts & refunds": one address for both, so it stays current on either page.
          { path: "/admin/money", element: <Navigate to="/admin/money/payouts" replace /> },
          { ...lazyPage("/admin/money/payouts", () => import("@/pages/admin/money/PayoutsPage")), handle: { title: "Payouts & refunds" } },
          { ...lazyPage("/admin/money/refunds", () => import("@/pages/admin/money/RefundsPage")), handle: { title: "Payouts & refunds" } },
          { ...lazyPage("/admin/users", () => import("@/pages/admin/users/UsersPage")), handle: { title: "Users" } },
          { ...lazyPage("/admin/users/:id", () => import("@/pages/admin/users/UserPage")), handle: { title: "Users" } },
          { ...lazyPage("/admin/stores", () => import("@/pages/admin/stores/StoresPage")), handle: { title: "Stores" } },
          { ...lazyPage("/admin/stores/:id", () => import("@/pages/admin/stores/StorePage")), handle: { title: "Stores" } },
          dash("/admin/moderation", "Product moderation", "F7"),
          dash("/admin/moderation/:id", "Listing", "F7"),
          { ...lazyPage("/admin/audit", () => import("@/pages/admin/audit/AuditPage")), handle: { title: "Audit log" } }
        ]
      },
      ...(showUiKit
        ? [
            {
              path: "/dev/ui",
              lazy: async () => ({ Component: (await import("@/pages/dev/UiKit")).default })
            }
          ]
        : [])
    ]
  }
];

export const router = createBrowserRouter(routes);
