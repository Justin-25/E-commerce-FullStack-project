import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { api, ApiError, unwrap } from "@/api/client";
import { safeNext, withNext } from "@/auth/authUtils";
import { useMe } from "@/auth/session";
import type { FollowState, Store } from "./storeState";

// One key, one shape (CLAUDE.md):
//   ["store", slug]                                 → StorePage (the same for everyone; the API lets browsers keep it a minute)
//   ["store", slug, "follow"]                       → FollowState (the signed-in shopper's; the API never caches it)
//   ["store", slug, "reviews", {rating, sort, page}] → ReviewList (pages/product/productApi.ts)
// The product grid is the search's ["search", query] with store=<slug> (pages/search/searchApi.ts).

export const storeKey = (slug: string) => ["store", slug] as const;
const followKey = (slug: string) => [...storeKey(slug), "follow"] as const;

export function useStore(slug: string, enabled: boolean) {
  return useQuery({
    queryKey: storeKey(slug),
    // A renamed store's old address answers 301 to the new one; the browser follows it, so this is the store either way.
    queryFn: async (): Promise<Store> => (await unwrap(api.GET("/api/v1/stores/{slug}", { params: { path: { slug } } }))).store,
    staleTime: 60_000,
    enabled
  });
}

/**
 * Follow and Following. Signed out, the button opens sign in and comes back here. Signed in, it changes at once (with
 * the follower count) and changes back if the server refuses; your own store is refused (409), which `ownStore` reports
 * so the page can explain it in the Modal.
 */
export function useFollow(slug: string) {
  const client = useQueryClient();
  const me = useMe().data;
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const [ownStore, setOwnStore] = useState(false);
  const key = followKey(slug);
  const state = useQuery({
    queryKey: key,
    queryFn: async (): Promise<FollowState> => unwrap(api.GET("/api/v1/stores/{slug}/follow", { params: { path: { slug } } })),
    enabled: Boolean(me)
  });
  const change = useMutation({
    mutationKey: key,
    mutationFn: (follow: boolean) =>
      follow ? unwrap(api.PUT("/api/v1/stores/{slug}/follow", { params: { path: { slug } } })) : unwrap(api.DELETE("/api/v1/stores/{slug}/follow", { params: { path: { slug } } })),
    onMutate: async (follow) => {
      await client.cancelQueries({ queryKey: key });
      const before = client.getQueryData<FollowState>(key);
      if (before && before.following !== follow) client.setQueryData<FollowState>(key, { following: follow, followerCount: Math.max(0, before.followerCount + (follow ? 1 : -1)) });
      return { before };
    },
    onError: (err, _follow, context) => {
      client.setQueryData(key, context?.before);
      if (err instanceof ApiError && err.status === 409) setOwnStore(true);
      // Something else changed it in the meantime (another tab, a second click): ask what's true now.
      else void client.invalidateQueries({ queryKey: key, exact: true });
    },
    onSuccess: (answer) => {
      // Only the last of several quick clicks decides what shows (an earlier answer would flip the button back).
      if (client.isMutating({ mutationKey: key }) === 1) client.setQueryData(key, answer);
    }
  });
  return {
    signedIn: Boolean(me),
    /** Known once the follow state has loaded (signed out: not following). */
    ready: !me || state.data !== undefined,
    following: state.data?.following ?? false,
    /** The live count after a follow (null until the state has loaded; the store's own count shows meanwhile). */
    followerCount: state.data?.followerCount ?? null,
    toggle: () => {
      if (!me) return void navigate(withNext("/sign-in", safeNext(pathname + search)));
      if (state.data === undefined) return;
      change.mutate(!state.data.following);
    },
    ownStore,
    closeOwnStore: () => setOwnStore(false)
  };
}
