import { mayUse, type AdminRole } from "@/auth/adminRoles";

/** "VD-21458", "#VD-21458" or "21458": an order number (the API's own rule, seller orders.service.ts search()). */
const ORDER_NUMBER = /^#?\s*(?:vd\s*-?\s*)?\d{1,9}$/i;

/**
 * Seller Center's top-bar search ("Search orders, products…"): orders on the orders pages, or when the words are an
 * order number, in every status (All); products otherwise. An empty search opens the list itself.
 */
export function sellerSearchHref(q: string, pathname: string): string {
  const orders = pathname.startsWith("/seller/orders") || ORDER_NUMBER.test(q);
  if (orders) return q ? `/seller/orders?tab=all&q=${encodeURIComponent(q)}` : "/seller/orders";
  return q ? `/seller/products?q=${encodeURIComponent(q)}` : "/seller/products";
}

/** "PO-2026-1116-K4Q2": a payout's reference. */
const PAYOUT = /^po-/i;

export type DashSearch = { /** What it can find, for this person. */ placeholder: string; href: (q: string, pathname: string) => string };

/**
 * Admin's top-bar search opens the list an admin's roles allow (Figma "Search orders, sellers, users…" is an admin with
 * Support and Finance): a payout's reference or an order number opens Payouts or Refunds, other words the users (on
 * Stores, the stores). Without Support: Finance's payouts (an email: refunds), or Moderation's listings. No role: none.
 */
export function adminSearch(roles: readonly AdminRole[] | undefined): DashSearch | null {
  const [support, finance, moderation] = [mayUse(roles, "SUPPORT"), mayUse(roles, "FINANCE"), mayUse(roles, "MODERATION")];
  if (!support && !finance && !moderation) return null;
  return {
    placeholder: support ? (finance ? "Search orders, sellers, users…" : "Search sellers, users…") : finance ? "Search payouts, refunds…" : "Search reported listings…",
    href: (q, pathname) => {
      const list = (path: string) => (q ? `${path}?q=${encodeURIComponent(q)}` : path);
      if (finance && PAYOUT.test(q)) return list("/admin/money/payouts");
      if (finance && ORDER_NUMBER.test(q)) return list("/admin/money/refunds");
      if (support) return list(pathname.startsWith("/admin/stores") ? "/admin/stores" : "/admin/users");
      if (finance) return list(q.includes("@") || (!q && pathname.startsWith("/admin/money/refunds")) ? "/admin/money/refunds" : "/admin/money/payouts");
      return list("/admin/moderation");
    }
  };
}
