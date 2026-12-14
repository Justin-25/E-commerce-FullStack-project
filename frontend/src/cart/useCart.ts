import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { api, unwrap } from "@/api/client";
import type { components } from "@/api/schema";
import { useMe } from "@/auth/session";
import { CART_MAX_LINES, CART_MAX_QUANTITY, readGuestCart, toItemsParam, useGuestCart, withAdded, writeGuestCart, type GuestLine } from "./guestCart";

export type Cart = components["schemas"]["Cart"];
export type CartGroup = Cart["groups"][number];
export type CartLine = CartGroup["items"][number];

/**
 * One key, one shape (project rule): everything under ["cart"] is a Cart. Signed in it's ["cart", userId]; a guest's is
 * ["cart", "guest", "id:2,id:1"] (their browser cart is part of the key, so a change shows the matching cart).
 */
export const cartKey = ["cart"] as const;
const guestKey = (lines: GuestLine[]) => [...cartKey, "guest", toItemsParam(lines)] as const;

export const EMPTY_CART: Cart = {
  groups: [],
  summary: { itemCount: 0, subtotalCentavos: 0, savingsCentavos: 0, deliveryCentavos: 0, totalCentavos: 0, issueCount: 0, canCheckout: false }
};

/** A refusal said in the shopper's words (a guest's checks happen here; a signed-in shopper's come from the API). */
class CartRefusal extends Error {}

async function preview(lines: GuestLine[]): Promise<Cart> {
  if (!lines.length) return EMPTY_CART;
  return (await unwrap(api.GET("/api/v1/cart/preview", { params: { query: { items: toItemsParam(lines) } } }))).cart;
}

/** Who the cart belongs to: undefined while sign-in is still being checked (nothing is asked yet). */
function useOwner() {
  const me = useMe();
  const guest = useGuestCart();
  if (me.isPending) return undefined;
  return me.data ? { userId: me.data.id, key: [...cartKey, me.data.id] as const } : { guest, key: guestKey(guest) };
}

/** The cart with today's prices and stock (the API never caches it). */
export function useCart() {
  const owner = useOwner();
  return useQuery({
    queryKey: owner?.key ?? [...cartKey, "unknown"],
    enabled: owner !== undefined,
    queryFn: async (): Promise<Cart> => (owner && "userId" in owner ? (await unwrap(api.GET("/api/v1/cart"))).cart : preview(owner?.guest ?? [])),
    // While a guest's changed cart loads, keep showing the last one (no flash of a skeleton).
    placeholderData: (previous) => previous,
    staleTime: 30_000
  });
}

/**
 * The header's count: the cart's items (quantities added up). A guest's is counted in the browser, so the header
 * doesn't ask the API on every page.
 */
export function useCartCount(): number | undefined {
  const me = useMe().data;
  const guest = useGuestCart();
  const cart = useQuery({
    queryKey: me ? [...cartKey, me.id] : [...cartKey, "unknown"],
    enabled: Boolean(me),
    queryFn: async (): Promise<Cart> => (await unwrap(api.GET("/api/v1/cart"))).cart,
    staleTime: 30_000
  });
  if (!me) return guest.reduce((sum, l) => sum + l.quantity, 0);
  return cart.data?.summary.itemCount;
}

/** After a refused or failed change (the last one pending), ask for the cart again: earlier answers were held back. */
export const refetchAfterError = (client: QueryClient) => (_data: unknown, error: Error | null) => {
  if (error && client.isMutating({ mutationKey: cartKey }) <= 1) void client.invalidateQueries({ queryKey: cartKey });
};

/** Puts a cart the API answered into the cache: only the last of several quick changes, so an older answer can't undo a newer one. */
export function settle(client: QueryClient, key: readonly unknown[], cart: Cart) {
  if (client.isMutating({ mutationKey: cartKey }) <= 1) client.setQueryData(key, cart);
}

/**
 * A guest's change: the API shows the new cart first (and refuses nothing, so the checks are made here from its
 * answer); only then is it kept in the browser, with its cart already in the cache.
 */
async function changeGuestCart(client: QueryClient, next: GuestLine[]): Promise<Cart> {
  const cart = await preview(next);
  client.setQueryData(guestKey(next), cart);
  writeGuestCart(next);
  return cart;
}

/** "Add to cart" (Product page, cards, Recommended for you). Rejects with a message to show next to the button. */
export function useAddToCart() {
  const client = useQueryClient();
  const me = useMe().data;
  return useMutation({
    mutationKey: cartKey,
    scope: { id: "cart" },
    onSettled: refetchAfterError(client),
    mutationFn: async ({ variantId, quantity }: { variantId: string; quantity: number }): Promise<Cart> => {
      if (me) {
        const { cart } = await unwrap(api.POST("/api/v1/cart/items", { body: { variantId, quantity } }));
        settle(client, [...cartKey, me.id], cart);
        return cart;
      }
      return guestAdd(client, variantId, quantity);
    }
  });
}

/** A guest's "Add to cart", with the same rules and words as the API's (which refuses nothing in a guest's preview). */
async function guestAdd(client: QueryClient, variantId: string, quantity: number): Promise<Cart> {
  const lines = readGuestCart();
  const inCart = lines.find((l) => l.variantId === variantId)?.quantity ?? 0;
  if (inCart + quantity > CART_MAX_QUANTITY) throw new CartRefusal(`You can buy up to ${CART_MAX_QUANTITY} of one item.`);
  if (!inCart && lines.length >= CART_MAX_LINES) throw new CartRefusal(`Your cart is full (${CART_MAX_LINES} different items). Check out or remove something first.`);
  const next = withAdded(lines, variantId, quantity);
  const cart = await preview(next);
  const line = cart.groups.flatMap((g) => g.items).find((i) => i.variantId === variantId);
  if (!line || line.issue === "unavailable") throw new CartRefusal("This item isn't available.");
  if (line.issue === "out_of_stock") throw new CartRefusal("This item is sold out.");
  if (line.issue === "not_enough_stock") {
    const left = line.maxQuantity;
    throw new CartRefusal(inCart > 0 ? `Only ${left} left, and ${inCart} ${inCart === 1 ? "is" : "are"} already in your cart.` : `Only ${left} left.`);
  }
  client.setQueryData(guestKey(next), cart);
  writeGuestCart(next);
  return cart;
}

const quantityIn = (cart: Cart, variantId: string) => cart.groups.flatMap((g) => g.items).find((i) => i.variantId === variantId)?.quantity ?? 0;

/**
 * "Buy now" (decided for F4b): the option and quantity go into the cart, then the whole cart is checked out (the API
 * checks out carts, not single items). Already in the cart with at least that many: nothing changes. With fewer: only
 * the difference is added, so the cart ends with the quantity chosen (and a refusal says how many are already in it).
 */
export function useBuyNow() {
  const client = useQueryClient();
  const me = useMe().data;
  return useMutation({
    mutationKey: cartKey,
    scope: { id: "cart" },
    onSettled: refetchAfterError(client),
    mutationFn: async ({ variantId, quantity }: { variantId: string; quantity: number }): Promise<Cart> => {
      if (me) {
        const { cart: now } = await unwrap(api.GET("/api/v1/cart"));
        const missing = quantity - quantityIn(now, variantId);
        const cart = missing > 0 ? (await unwrap(api.POST("/api/v1/cart/items", { body: { variantId, quantity: missing } }))).cart : now;
        settle(client, [...cartKey, me.id], cart);
        return cart;
      }
      const inCart = readGuestCart().find((l) => l.variantId === variantId)?.quantity ?? 0;
      return quantity > inCart ? guestAdd(client, variantId, quantity - inCart) : preview(readGuestCart());
    }
  });
}

/** Change a line's quantity (it also clears its "price changed" note: the shopper has seen today's price). */
export function useSetQuantity() {
  const client = useQueryClient();
  const me = useMe().data;
  return useMutation({
    mutationKey: cartKey,
    scope: { id: "cart" },
    onSettled: refetchAfterError(client),
    mutationFn: async ({ variantId, quantity }: { variantId: string; quantity: number }): Promise<Cart> => {
      if (me) {
        const { cart } = await unwrap(api.PATCH("/api/v1/cart/items/{variantId}", { params: { path: { variantId } }, body: { quantity } }));
        settle(client, [...cartKey, me.id], cart);
        return cart;
      }
      return changeGuestCart(client, readGuestCart().map((l) => (l.variantId === variantId ? { ...l, quantity } : l)));
    }
  });
}

/** Remove a line (removing twice is fine). */
export function useRemoveLine() {
  const client = useQueryClient();
  const me = useMe().data;
  return useMutation({
    mutationKey: cartKey,
    scope: { id: "cart" },
    onSettled: refetchAfterError(client),
    mutationFn: async (variantId: string): Promise<Cart> => {
      if (me) {
        const { cart } = await unwrap(api.DELETE("/api/v1/cart/items/{variantId}", { params: { path: { variantId } } }));
        settle(client, [...cartKey, me.id], cart);
        return cart;
      }
      return changeGuestCart(client, readGuestCart().filter((l) => l.variantId !== variantId));
    }
  });
}
