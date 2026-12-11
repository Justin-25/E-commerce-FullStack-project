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

/** Admin's top-bar search: users, until F7 decides more. */
export const adminSearchHref = (q: string) => (q ? `/admin/users?q=${encodeURIComponent(q)}` : "/admin/users");
