import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError, unwrap } from "@/api/client";
import type { components } from "@/api/schema";
import { useMe } from "@/auth/session";
import { toItemsParam, useGuestCart } from "@/cart/guestCart";
import { cartKey, refetchAfterError, settle, type Cart } from "@/cart/useCart";
import { useWishlistNotice } from "@/catalog/wishlistNotice";
import { wishlistIdsKey, wishlistKey } from "@/catalog/useWishlist";

export type Recommendations = components["schemas"]["Recommendations"];

/**
 * "Recommended for you" (GET /cart/recommendations): never what's in the cart, so the key follows the cart's options
 * (adding one of them brings a new suggestion). One key, one shape: ["cart-recommendations", …] is always Recommendations.
 */
export function useRecommendations(cart: Cart | undefined) {
  const me = useMe();
  const guest = useGuestCart();
  const options = (cart?.groups.flatMap((g) => g.items.map((i) => i.variantId)) ?? []).sort().join(",");
  return useQuery({
    queryKey: ["cart-recommendations", me.data?.id ?? "guest", options],
    enabled: !me.isPending && cart !== undefined,
    queryFn: async (): Promise<Recommendations> =>
      unwrap(api.GET("/api/v1/cart/recommendations", { params: { query: me.data || !guest.length ? {} : { items: toItemsParam(guest) } } })),
    placeholderData: (previous) => previous,
    staleTime: 60_000
  });
}

/**
 * "Save for later" (decided for F4a): saves the product to the Wishlist, then takes the line out of the cart. A full
 * wishlist (409) is explained in the shared Modal and the line stays. Signed in only (the page sends guests to sign in).
 */
export function useMoveToWishlist() {
  const client = useQueryClient();
  const me = useMe().data;
  const notice = useWishlistNotice();
  return useMutation({
    mutationKey: cartKey,
    scope: { id: "cart" },
    mutationFn: async ({ productId, variantId }: { productId: string; variantId: string }): Promise<Cart> => {
      await unwrap(api.PUT("/api/v1/wishlist/{id}", { params: { path: { id: productId } } }));
      client.setQueryData<string[]>(wishlistIdsKey, (ids = []) => [...new Set([...ids, productId])]);
      void client.invalidateQueries({ queryKey: wishlistKey, exact: true });
      const { cart } = await unwrap(api.DELETE("/api/v1/cart/items/{variantId}", { params: { path: { variantId } } }));
      if (me) settle(client, [...cartKey, me.id], cart);
      return cart;
    },
    onError: (err) => {
      if (err instanceof ApiError && err.status === 409) notice.full();
    },
    onSettled: refetchAfterError(client)
  });
}
