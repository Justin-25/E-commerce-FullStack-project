import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { api, ApiError, unwrap } from "@/api/client";
import type { components } from "@/api/schema";
import type { IconName } from "@/components/icons/Icon";
import { cartKey } from "@/cart/useCart";

export type CheckoutSummary = components["schemas"]["CheckoutSummary"];
export type Order = components["schemas"]["Order"];
export type OrderPackage = Order["packages"][number];
export type PlacedOrder = components["schemas"]["PlacedOrder"];
export type PaymentMethod = Order["payment"]["method"];
export type DeliveryOption = "STANDARD" | "EXPRESS";
/** What the shopper chose on the checkout page (left out = the API's default: default address, Standard). */
export type Choices = { addressId?: string; delivery: Record<string, DeliveryOption>; paymentMethod?: PaymentMethod };

/** Figma's payment methods (checkout and "Payment didn't go through"). */
export const METHODS: Record<PaymentMethod, { title: string; description: string; icon: IconName; short: string }> = {
  GCASH: { title: "GCash", description: "You'll approve the payment in your GCash app", icon: "wallet", short: "GCash" },
  MAYA: { title: "Maya", description: "You'll approve the payment in your Maya app", icon: "wallet", short: "Maya" },
  CARD: { title: "Credit / debit card", description: "Visa or Mastercard · protected by 3D Secure", icon: "credit-card", short: "card" },
  COD: { title: "Cash on delivery", description: "Pay the rider when your packages arrive", icon: "banknote", short: "cash on delivery" }
};
export const METHOD_ORDER: PaymentMethod[] = ["GCASH", "MAYA", "CARD", "COD"];
/** The API's cash-on-delivery limit (orders.service.ts), for "Try again" where no checkout summary is asked. */
export const COD_LIMIT_CENTAVOS = 500_000;

/** The checkout page, asked again after every choice: the server decides every peso (nothing is saved or reserved). */
export function useCheckoutSummary(choices: Choices, enabled = true) {
  return useQuery({
    queryKey: ["checkout-summary", choices],
    enabled,
    queryFn: async (): Promise<CheckoutSummary> => {
      try {
        return await unwrap(api.POST("/api/v1/checkout/summary", { body: choices }));
      } catch (err) {
        // The chosen address was removed (in another tab): the default one is used instead.
        if (err instanceof ApiError && err.status === 404 && choices.addressId) return unwrap(api.POST("/api/v1/checkout/summary", { body: { ...choices, addressId: undefined } }));
        throw err;
      }
    },
    // While new totals load, keep showing the last ones (the button waits for the new ones).
    placeholderData: keepPreviousData,
    staleTime: 0
  });
}

/**
 * One Idempotency-Key per checkout: a double click, a retry or a reload before the answer gets the same order, never
 * two. Kept for the tab's session until an order is made with it.
 */
const KEY = "vendora.checkout-key";
let memoryKey: string | null = null;
function checkoutKey(): string {
  try {
    const saved = sessionStorage.getItem(KEY);
    if (saved) return saved;
    const key = crypto.randomUUID();
    sessionStorage.setItem(KEY, key);
    return key;
  } catch {
    // Storage blocked: one key for this page's life.
    memoryKey ??= crypto.randomUUID();
    return memoryKey;
  }
}
function forgetCheckoutKey() {
  memoryKey = null;
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // nothing kept
  }
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** How many times "still being placed" (409 request_in_progress) is quietly waited out before giving up. */
const MAX_WAITS = 10;

export const orderKey = (id: string) => ["order", id] as const;

/** After an order is made or changed: its page, the cart (paid orders leave it) and the orders list are asked again. */
function refreshAround(client: QueryClient, order: Order) {
  client.setQueryData(orderKey(order.id), order);
  void client.invalidateQueries({ queryKey: cartKey });
  void client.invalidateQueries({ queryKey: ["orders"] });
}

export type PlaceOrderBody = { addressId: string; delivery: Record<string, DeliveryOption>; paymentMethod: PaymentMethod; expectedTotalCentavos: number };

/**
 * "Place order". A repeat that arrives while the first is still getting PayMongo's page (409 request_in_progress,
 * Retry-After) is sent again after the wait, so a double click ends on the same order without an error.
 */
export function usePlaceOrder() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (body: PlaceOrderBody): Promise<PlacedOrder> => {
      const key = checkoutKey();
      for (let waits = 0; ; waits++) {
        try {
          const placed = await unwrap(api.POST("/api/v1/orders", { params: { header: { "Idempotency-Key": key } }, body }));
          forgetCheckoutKey();
          return placed;
        } catch (err) {
          const inProgress = err instanceof ApiError && err.details.reason === "request_in_progress";
          if (inProgress && waits < MAX_WAITS) {
            await wait(Math.max(1, Number(err.details.retryAfterSeconds) || 1) * 1000);
            continue;
          }
          // A clear refusal means no open order has this key (refused before one was made, or made and undone because
          // PayMongo couldn't be reached), so the next try starts afresh. A lost answer (offline, a crash) keeps it:
          // trying again then can't order twice.
          if (err instanceof ApiError && !inProgress && ((err.status >= 400 && err.status < 500) || err.status === 503)) forgetCheckoutKey();
          throw err;
        }
      }
    },
    onSuccess: (placed) => refreshAround(client, placed.order)
  });
}

/**
 * One order (the payment and confirmation page; Order tracking in F4c uses the same key and shape). While it waits for
 * an online payment it's asked every 3 seconds: the API then asks PayMongo, so the page turns to "Order confirmed"
 * by itself once the payment goes through.
 */
/** One order (what's cached under orderKey). */
export const fetchOrder = async (id: string): Promise<Order> => (await unwrap(api.GET("/api/v1/orders/{id}", { params: { path: { id } } }))).order;

export function useOrder(id: string | null, { poll }: { poll: boolean }) {
  return useQuery({
    queryKey: orderKey(id ?? "none"),
    enabled: id !== null,
    queryFn: () => fetchOrder(id ?? ""),
    refetchInterval: (query) => (poll && query.state.data?.status === "PENDING_PAYMENT" ? 3000 : false),
    staleTime: 0,
    retry: (count, err) => !(err instanceof ApiError && err.status < 500) && count < 2
  });
}

/** "Try again" (same or another method): the previous PayMongo page is stopped first, so it can't also be paid. */
export function useRetryPayment(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (paymentMethod: PaymentMethod): Promise<PlacedOrder> =>
      unwrap(api.POST("/api/v1/orders/{id}/payment", { params: { path: { id } }, body: { paymentMethod } })),
    onSuccess: (placed) => refreshAround(client, placed.order)
  });
}

/**
 * Cancel an unpaid order: its held stock goes back, so the cart can be checked out again. Asked about first: an order
 * that got paid meanwhile is kept (the same request would cancel and refund a paid order).
 */
export function useCancelOrder(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (): Promise<Order> => {
      const now = (await unwrap(api.GET("/api/v1/orders/{id}", { params: { path: { id } } }))).order;
      if (now.status !== "PENDING_PAYMENT") return now;
      return (await unwrap(api.POST("/api/v1/orders/{id}/cancel", { params: { path: { id } } }))).order;
    },
    onSuccess: (order) => refreshAround(client, order)
  });
}

/** Where PayMongo sends the shopper back to (the API's success_url), and where an order's payment state is shown. */
export const paymentPath = (orderId: string) => `/checkout/payment?order=${orderId}`;

/**
 * Off to PayMongo's page in this tab (decided for F4b). The page being left first takes the order's payment address,
 * so coming back (the browser's Back, or PayMongo's own link) lands on that order, never on a second checkout of the
 * same cart.
 */
export function goPay(url: string, paymentPage: string) {
  window.history.replaceState(window.history.state, "", paymentPage);
  window.location.assign(url);
}

/**
 * Back from PayMongo, a browser may show the page left from its memory (the back-forward cache) although its address
 * is now the order's payment page (goPay): load that address instead.
 */
export function useReloadWhenRestored() {
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) window.location.reload();
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);
}
