import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap } from "@/api/client";
import type { CancelReason, SellerOrder, ShipmentInput } from "./orderState";
import { filenameFrom, type OrdersView, type SellerOrderList } from "./ordersState";

/**
 * One key, one shape: everything under ["seller-orders"] is a SellerOrderList (a page of Seller Center's orders), and
 * ["seller-order", id] is one SellerOrder (the order page). Shipping or cancelling refreshes the lists.
 */
export const ordersKey = (view: OrdersView) => ["seller-orders", view] as const;
export const orderKey = (id: string) => ["seller-order", id] as const;
const LISTS = ["seller-orders"] as const;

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

/** GET /seller/orders/{id}: the order page (and its packing slip). */
export function useSellerOrder(id: string) {
  return useQuery({
    queryKey: orderKey(id),
    queryFn: async (): Promise<SellerOrder> => (await unwrap(api.GET("/api/v1/seller/orders/{id}", { params: { path: { id } } }))).order
  });
}

/** "Mark as shipped", or fixing the details until it's delivered: the answer is the order as it is now. */
export function useShipOrder(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (body: ShipmentInput): Promise<SellerOrder> => (await unwrap(api.PUT("/api/v1/seller/orders/{id}/shipment", { params: { path: { id } }, body }))).order,
    onSuccess: (order) => {
      client.setQueryData(orderKey(id), order);
      void client.invalidateQueries({ queryKey: LISTS });
    }
  });
}

/** "Cancel order" with a reason. "Out of stock" sets the items' stock to 0, so the products lists and forms refresh too. */
export function useCancelOrder(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (reason: CancelReason): Promise<SellerOrder> => (await unwrap(api.POST("/api/v1/seller/orders/{id}/cancel", { params: { path: { id } }, body: { reason } }))).order,
    onSuccess: (order) => {
      client.setQueryData(orderKey(id), order);
      void client.invalidateQueries({ queryKey: LISTS });
      void client.invalidateQueries({ queryKey: ["seller-products"] });
      void client.invalidateQueries({ queryKey: ["seller-product"] });
    }
  });
}
