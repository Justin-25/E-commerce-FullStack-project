import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { api, unwrap } from "@/api/client";
import { STORE_LISTS, STORE_RECORDS } from "../parts/keys";
import type { Listing, ModerationQueue, ModerationView } from "./moderationState";

// One key, one shape: the queues are ModerationQueues, a listing is one Listing.
const QUEUES = ["admin-moderation"] as const;
const listingKey = (productId: string) => ["admin-listing", productId] as const;
/** What the dashboard counts ("23 open") changes with every decision. */
const DASHBOARD = ["admin-dashboard"] as const;

/** Several moderators work on the same queue, so it's fetched again whenever it opens (the last one shows meanwhile). */
export function useModerationQueue(view: ModerationView, enabled: boolean) {
  return useQuery({
    queryKey: [...QUEUES, view.tab, view.q, view.page],
    queryFn: async (): Promise<ModerationQueue> => unwrap(api.GET("/api/v1/admin/moderation", { params: { query: { tab: view.tab, q: view.q || undefined, page: view.page } } })),
    staleTime: 0,
    placeholderData: keepPreviousData,
    enabled
  });
}

export function useListing(productId: string) {
  return useQuery({
    queryKey: listingKey(productId),
    queryFn: async (): Promise<Listing> => (await unwrap(api.GET("/api/v1/admin/moderation/{productId}", { params: { path: { productId } } }))).listing,
    staleTime: 0
  });
}

/** The three decisions about a listing. Each answers with the listing as it is now. */
export function useListingActions(productId: string) {
  const client = useQueryClient();
  return useMemo(() => {
    const refreshAround = () => {
      // A warning can suspend the store (and taking one back can lift that), so Stores is out of date too.
      for (const queryKey of [QUEUES, DASHBOARD, STORE_LISTS, STORE_RECORDS]) void client.invalidateQueries({ queryKey });
    };
    const decided = async (call: Promise<{ listing: Listing }>) => {
      const { listing } = await call;
      client.setQueryData(listingKey(productId), listing);
      refreshAround();
      return listing;
    };
    const path = { params: { path: { productId } } };
    return {
      /** `warning`: why the seller is warned; null keeps the listing without telling them. */
      keep: (warning: string | null) => decided(unwrap(api.POST("/api/v1/admin/moderation/{productId}/keep", { ...path, body: warning === null ? {} : { warning } }))),
      remove: (reason: string, warn: boolean) => decided(unwrap(api.POST("/api/v1/admin/moderation/{productId}/remove", { ...path, body: { reason, warn } }))),
      restore: (withdrawWarning: boolean) => decided(unwrap(api.POST("/api/v1/admin/moderation/{productId}/restore", { ...path, body: { withdrawWarning } }))),
      /** Another moderator was faster: show how things are now. */
      refused: () => {
        void client.invalidateQueries({ queryKey: listingKey(productId) });
        refreshAround();
      }
    };
  }, [client, productId]);
}
