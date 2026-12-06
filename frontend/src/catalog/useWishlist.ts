import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation, useNavigate } from "react-router";
import { api, ApiError, unwrap } from "@/api/client";
import type { components } from "@/api/schema";
import { safeNext, withNext } from "@/auth/authUtils";
import { useMe } from "@/auth/session";
import { useWishlistNotice } from "./wishlistNotice";

export type Wishlist = components["schemas"]["Wishlist"];
export type WishlistItem = Wishlist["items"][number];

/**
 * One key, one shape (CLAUDE.md): ["wishlist"] is the Wishlist page (items, price drops); ["wishlist", "ids"] is always
 * string[]: the saved product ids, for the hearts on every product card.
 */
export const wishlistIdsKey = ["wishlist", "ids"] as const;
export const wishlistKey = ["wishlist"] as const;

/** Which products are saved. Signed out: none (the heart then leads to sign in). */
export function useWishlistIds() {
  const me = useMe().data;
  return useQuery({
    queryKey: wishlistIdsKey,
    queryFn: async (): Promise<string[]> => (await unwrap(api.GET("/api/v1/wishlist/ids"))).productIds,
    enabled: Boolean(me),
    staleTime: 60_000
  });
}

/**
 * The Wishlist page: saved products newest first, with price drops (the API never caches it). Its answer is also the
 * newest list of saved ids, so the hearts (and the page, which hides an item the moment its heart is pressed) agree
 * with it, e.g. after something was saved in another tab.
 */
export function useWishlist() {
  const client = useQueryClient();
  return useQuery({
    queryKey: wishlistKey,
    queryFn: async (): Promise<Wishlist> => {
      const wishlist = await unwrap(api.GET("/api/v1/wishlist"));
      client.setQueryData<string[]>(wishlistIdsKey, wishlist.items.map((i) => i.productId));
      return wishlist;
    }
  });
}

/**
 * The heart: saves or removes at once (the heart changes before the answer, and changes back if it fails). Signed out,
 * it opens sign in and comes back to this page. A full wishlist (409) is explained in the shared Modal.
 */
export function useToggleWishlist() {
  const client = useQueryClient();
  const me = useMe().data;
  const navigate = useNavigate();
  const notice = useWishlistNotice();
  const { pathname, search } = useLocation();
  const toggle = useMutation({
    mutationKey: wishlistKey,
    mutationFn: ({ id, save }: { id: string; save: boolean }) =>
      save ? unwrap(api.PUT("/api/v1/wishlist/{id}", { params: { path: { id } } })) : unwrap(api.DELETE("/api/v1/wishlist/{id}", { params: { path: { id } } })),
    onMutate: async ({ id, save }) => {
      // Both keys: a list still on its way would bring the item back.
      await client.cancelQueries({ queryKey: wishlistKey });
      const before = client.getQueryData<string[]>(wishlistIdsKey);
      client.setQueryData<string[]>(wishlistIdsKey, (ids = []) => (save ? [...new Set([...ids, id])] : ids.filter((x) => x !== id)));
      return { before };
    },
    onError: (err, _vars, context) => {
      client.setQueryData(wishlistIdsKey, context?.before);
      if (err instanceof ApiError && err.status === 409) notice.full();
    },
    onSettled: () => {
      // Ask again only after the last of several quick changes: an earlier answer could bring back an item still being removed.
      if (client.isMutating({ mutationKey: wishlistKey }) === 1) void client.invalidateQueries({ queryKey: wishlistKey });
    }
  });
  return (id: string, save: boolean) => {
    if (!me) return void navigate(withNext("/sign-in", safeNext(pathname + search)));
    toggle.mutate({ id, save });
  };
}
