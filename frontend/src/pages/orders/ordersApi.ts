import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { api, ApiError, unwrap } from "@/api/client";
import { useMe } from "@/auth/session";
import { mergeNoticeKey, type MergeNotice } from "@/cart/mergeNotice";
import { cartKey, refetchAfterError, settle } from "@/cart/useCart";
import { orderKey, useOrder, type Order } from "@/pages/checkout/checkoutApi";
import { parseOrderRef, type OrderList, type OrdersView } from "./ordersState";

/** One key, one shape: everything under ["orders"] is an OrderList (a page of "Your orders"). */
export const ordersKey = (view: OrdersView) => ["orders", view] as const;

/** "Your orders": one page of one tab, maybe searched. While another page loads, the last one stays on screen. */
export function useOrders(view: OrdersView, enabled = true) {
  return useQuery({
    queryKey: ordersKey(view),
    enabled,
    queryFn: async (): Promise<OrderList> => unwrap(api.GET("/api/v1/orders", { params: { query: { tab: view.tab, q: view.q || undefined, page: view.page } } })),
    placeholderData: keepPreviousData
  });
}

/**
 * The order page's order, from its address: an id (Track my order, emails) is asked for directly; a number like
 * VD-21458 is first looked up with the orders search. `missing` = no such order for this shopper.
 */
export function useOrderByRef(ref: string) {
  const parsed = parseOrderRef(ref);
  const number = parsed && "number" in parsed ? parsed.number : null;
  const lookup = useOrders({ tab: "all", q: number ?? "", page: 1 }, number !== null);
  const found = number ? lookup.data?.items.find((o) => o.number === number) : undefined;
  const id = parsed && "id" in parsed ? parsed.id : (found?.id ?? null);
  const order = useOrder(id, { poll: false });
  const lookedUp = number !== null && lookup.isSuccess && !lookup.isPlaceholderData;
  const refused = order.error instanceof ApiError && order.error.status >= 400 && order.error.status < 500;
  const missing = parsed === null || (lookedUp && !found) || refused;
  return { order, missing, lookupError: number !== null && lookup.isError ? lookup : null };
}

/** An order changed here: its page shows the new state at once, and the orders list is asked again. */
function changed(client: QueryClient, order: Order) {
  client.setQueryData(orderKey(order.id), order);
  void client.invalidateQueries({ queryKey: ["orders"] });
}

/**
 * "Order received" for one package (sellers can't mark their own deliveries): it's delivered and the seller is paid.
 * A refusal (not shipped yet, or already confirmed automatically) asks for the order again.
 */
export function useConfirmReceived(orderId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (packageId: string): Promise<Order> =>
      (await unwrap(api.POST("/api/v1/orders/{id}/packages/{packageId}/received", { params: { path: { id: orderId, packageId } } }))).order,
    onSuccess: (order) => changed(client, order),
    onError: () => void client.invalidateQueries({ queryKey: orderKey(orderId) })
  });
}

/**
 * "Cancel order" within an hour of paying (or of placing a cash-on-delivery order): every package not shipped yet is
 * cancelled and refunded. Only offered while the API says `canCancel`; a refusal (the hour just ended, it shipped)
 * asks for the order again.
 */
export function useCancelPaidOrder(orderId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (): Promise<Order> => (await unwrap(api.POST("/api/v1/orders/{id}/cancel", { params: { path: { id: orderId } } }))).order,
    onSuccess: (order) => {
      changed(client, order);
      // A cancelled package's stock is back on sale; the cart's "only N left" notes may change.
      void client.invalidateQueries({ queryKey: cartKey });
    },
    onError: () => void client.invalidateQueries({ queryKey: orderKey(orderId) })
  });
}

/**
 * "Buy again": the order's items go back into the cart (added to what's there; the API skips what can't be bought and
 * says so). Queued with the cart's other changes, like Add to cart.
 */
export function useBuyAgain(order: { id: string; number: string }) {
  const client = useQueryClient();
  const me = useMe().data;
  return useMutation({
    mutationKey: cartKey,
    scope: { id: "cart" },
    onSettled: refetchAfterError(client),
    mutationFn: async () => {
      const { cart, merge } = await unwrap(api.POST("/api/v1/orders/{id}/buy-again", { params: { path: { id: order.id } } }));
      if (me) settle(client, [...cartKey, me.id], cart);
      const changedItems = merge.skipped.length + merge.adjusted.length;
      client.setQueryData<MergeNotice>(mergeNoticeKey, () => (changedItems ? { changed: changedItems, order: order.number } : null));
      return cart;
    }
  });
}
