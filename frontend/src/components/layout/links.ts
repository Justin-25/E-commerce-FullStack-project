// Where the header, footer and menus link to. Figma's labels; the targets are real routes. Links for things the demo
// doesn't have (gift cards, careers, …) go to one "not part of the demo" page so nothing is a dead end.
import type { AdminRole } from "@/auth/adminRoles";
import type { IconName } from "@/components/icons/Icon";

/** The page width from Figma: 1200 px of content (120 px margins at 1440); 24 px margins on tablets, 16 on phones. */
export const CONTAINER = "mx-auto w-full max-w-[1248px] px-4 md:px-6";

export type NavLinkItem = { label: string; to: string };

export const info = (topic: string) => `/info/${topic}`;

/** The header's category row. Slugs are the catalog's top-level categories (backend demo data). */
export const CATEGORY_LINKS: NavLinkItem[] = [
  { label: "Electronics", to: "/search?category=electronics" },
  { label: "Fashion", to: "/search?category=fashion" },
  { label: "Home & Kitchen", to: "/search?category=home-kitchen" },
  { label: "Beauty", to: "/search?category=beauty" },
  // Figma says "Sports & Outdoors"; the catalog's category is "Sports & Fitness", so the link says what it opens.
  { label: "Sports & Fitness", to: "/search?category=sports-fitness" },
  { label: "Best sellers", to: "/search?sort=best_selling" },
  { label: "New arrivals", to: "/search?sort=newest" }
];

export const DEALS_LINK: NavLinkItem = { label: "Today's deals", to: "/search?deal=true" };

export const FOOTER_COLUMNS: { title: string; links: NavLinkItem[] }[] = [
  {
    title: "Shop",
    links: [DEALS_LINK, { label: "New arrivals", to: "/search?sort=newest" }, { label: "Best sellers", to: "/search?sort=best_selling" }, { label: "Gift cards", to: info("gift-cards") }]
  },
  {
    title: "Sell on Vendora",
    links: [
      { label: "Start selling", to: "/seller/onboarding" },
      { label: "Seller center", to: "/seller" },
      { label: "Fees & pricing", to: info("fees") },
      { label: "Seller success stories", to: info("seller-stories") }
    ]
  },
  {
    title: "Help",
    links: [
      { label: "Track your order", to: "/orders" },
      { label: "Returns & refunds", to: info("returns") },
      { label: "Shipping info", to: info("shipping") },
      { label: "Contact us", to: info("contact") }
    ]
  },
  {
    title: "Company",
    links: [
      { label: "About Vendora", to: info("about") },
      { label: "Careers", to: info("careers") },
      { label: "Privacy policy", to: info("privacy") },
      { label: "Terms of service", to: info("terms") }
    ]
  }
];

/** The titles of the "not part of the demo" pages. */
export const INFO_TOPICS: Record<string, string> = {
  "help-center": "Help center",
  "gift-cards": "Gift cards",
  fees: "Fees & pricing",
  "seller-stories": "Seller success stories",
  returns: "Returns & refunds",
  shipping: "Shipping info",
  contact: "Contact us",
  about: "About Vendora",
  careers: "Careers",
  privacy: "Privacy policy",
  terms: "Terms of service"
};

export type SideNavItem = { label: string; to: string; icon: IconName; end?: boolean; /** Admin pages that need one of the admin roles (left out of the menu without it). */ role?: AdminRole };

/** Seller Center sidebar (Figma _dash.js SELLER_NAV). Figma's "Reviews" is left out: the API has no seller reviews page yet (decided 2026-12-10). */
export const SELLER_NAV: SideNavItem[] = [
  { label: "Dashboard", to: "/seller", icon: "grid", end: true },
  { label: "Products", to: "/seller/products", icon: "package" },
  { label: "Orders", to: "/seller/orders", icon: "cart" },
  { label: "Payouts", to: "/seller/payouts", icon: "wallet" },
  { label: "Store settings", to: "/seller/store", icon: "settings" }
];

/**
 * Admin sidebar. Figma also has Orders, Reports and Settings, which have no admin feature in the API, so they are left
 * out. Figma's "Products" is the moderation page (its screens are titled "Product moderation"). Each admin sees the
 * pages their roles open (F7a).
 */
export const ADMIN_NAV: SideNavItem[] = [
  { label: "Dashboard", to: "/admin", icon: "grid", end: true },
  { label: "Seller approvals", to: "/admin/approvals", icon: "badge-check", role: "SUPPORT" },
  { label: "Stores", to: "/admin/stores", icon: "store", role: "SUPPORT" },
  { label: "Products", to: "/admin/moderation", icon: "package", role: "MODERATION" },
  { label: "Payouts & refunds", to: "/admin/money/payouts", icon: "wallet", role: "FINANCE" },
  { label: "Users", to: "/admin/users", icon: "user", role: "SUPPORT" },
  { label: "Audit log", to: "/admin/audit", icon: "clock" }
];

/** Shopper account menu (Figma _account.js). Payment methods and Notifications have no page yet (see F2). */
export const ACCOUNT_NAV: SideNavItem[] = [
  { label: "Orders", to: "/orders", icon: "package" },
  { label: "Addresses", to: "/account/addresses", icon: "map-pin" },
  { label: "Wishlist", to: "/wishlist", icon: "heart" },
  { label: "Sign-in & security", to: "/account/security", icon: "lock" }
];

/** "Cart" or "Cart, 2 items": what the cart links say to screen readers (the quantities added up, useCartCount). */
export const cartLabel = (count?: number) => (count ? `Cart, ${count} ${count === 1 ? "item" : "items"}` : "Cart");
