import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { api, unwrap } from "@/api/client";
import { filenameFrom, type OrdersView, type SellerOrderList } from "./ordersState";

/** One key, one shape: everything under ["seller-orders"] is a SellerOrderList (a page of Seller Center's orders). */
export const ordersKey = (view: OrdersView) => ["seller-orders", view] as const;

/** One page of the orders list. While another page or tab loads, the last one stays on screen (dimmed). */
export function useSellerOrders(view: OrdersView) {
  return useQuery({
    queryKey: ordersKey(view),
    queryFn: async (): Promise<SellerOrderList> =>
      unwrap(api.GET("/api/v1/seller/orders", { params: { query: { tab: view.tab, q: view.q || undefined, page: view.page } } })),
    placeholderData: keepPreviousData
  });
}

/**
 * "Export CSV": the orders of this tab and search as a file. It goes through the API client (not a plain link), so an
 * expired sign-in is refreshed first and a refusal becomes a message instead of a saved error page. The bytes are kept
 * as they come (the file starts with a byte-order mark, so Excel reads ₱ and ñ right). Returns the file's name.
 */
export async function downloadOrders(view: OrdersView): Promise<string> {
  const result = await api.GET("/api/v1/seller/orders/export", { params: { query: { tab: view.tab, q: view.q || undefined } }, parseAs: "blob" });
  const blob = await unwrap(Promise.resolve(result));
  const filename = filenameFrom(result.response.headers.get("content-disposition"));
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return filename;
}
