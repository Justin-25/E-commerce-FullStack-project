import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation, useNavigate } from "react-router";
import { api, unwrap } from "@/api/client";
import { safeNext, withNext } from "@/auth/authUtils";
import { useMe } from "@/auth/session";

/** ["wishlist", "ids"] is always string[]: the saved product ids, for the hearts on every product card. */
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
 * The heart: saves or removes at once (the heart changes before the answer, and changes back if it fails). Signed out,
 * it opens sign in and comes back to this page.
 */
export function useToggleWishlist() {
  const client = useQueryClient();
  const me = useMe().data;
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const toggle = useMutation({
    mutationFn: ({ id, save }: { id: string; save: boolean }) =>
      save ? unwrap(api.PUT("/api/v1/wishlist/{id}", { params: { path: { id } } })) : unwrap(api.DELETE("/api/v1/wishlist/{id}", { params: { path: { id } } })),
    onMutate: async ({ id, save }) => {
      await client.cancelQueries({ queryKey: wishlistIdsKey });
      const before = client.getQueryData<string[]>(wishlistIdsKey);
      client.setQueryData<string[]>(wishlistIdsKey, (ids = []) => (save ? [...new Set([...ids, id])] : ids.filter((x) => x !== id)));
      return { before };
    },
    onError: (_err, _vars, context) => client.setQueryData(wishlistIdsKey, context?.before),
    onSettled: () => {
      void client.invalidateQueries({ queryKey: wishlistKey });
    }
  });
  return (id: string, save: boolean) => {
    if (!me) return void navigate(withNext("/sign-in", safeNext(pathname + search)));
    toggle.mutate({ id, save });
  };
}
