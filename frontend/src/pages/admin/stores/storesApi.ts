import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { api, unwrap } from "@/api/client";
import { STORE_LISTS, storeKey, USER_LISTS, USER_RECORDS } from "../parts/keys";
import type { AdminStore, StoreList, StoresView } from "./storesState";

/** One page of the list. Fetched again whenever it opens; the last page shows meanwhile. */
export function useStores(view: StoresView) {
  return useQuery({
    queryKey: [...STORE_LISTS, view.tab, view.q, view.page],
    queryFn: async (): Promise<StoreList> => unwrap(api.GET("/api/v1/admin/stores", { params: { query: { tab: view.tab, q: view.q || undefined, page: view.page } } })),
    staleTime: 0,
    placeholderData: keepPreviousData
  });
}

export function useAdminStore(storeId: string) {
  return useQuery({
    queryKey: storeKey(storeId),
    queryFn: async (): Promise<AdminStore> => (await unwrap(api.GET("/api/v1/admin/stores/{storeId}", { params: { path: { storeId } } }))).store,
    staleTime: 0
  });
}

/** Support's decisions about a store. Each answers with the store as it is now. */
export function useStoreActions(storeId: string) {
  const client = useQueryClient();
  return useMemo(() => {
    const refreshAround = () => {
      void client.invalidateQueries({ queryKey: STORE_LISTS });
      // The owner's page names the store and says whether it's live.
      void client.invalidateQueries({ queryKey: USER_LISTS });
      void client.invalidateQueries({ queryKey: USER_RECORDS });
    };
    const decided = async (call: Promise<{ store: AdminStore }>) => {
      const { store } = await call;
      client.setQueryData(storeKey(storeId), store);
      refreshAround();
      return store;
    };
    const path = { params: { path: { storeId } } };
    return {
      suspend: (reason: string) => decided(unwrap(api.POST("/api/v1/admin/stores/{storeId}/suspend", { ...path, body: { reason } }))),
      reactivate: () => decided(unwrap(api.POST("/api/v1/admin/stores/{storeId}/reactivate", path))),
      rename: (name: string) => decided(unwrap(api.POST("/api/v1/admin/stores/{storeId}/rename", { ...path, body: { name } }))),
      /** Another admin was faster, or the owner's account changed: show how things are now. */
      refused: () => {
        void client.invalidateQueries({ queryKey: storeKey(storeId) });
        refreshAround();
      }
    };
  }, [client, storeId]);
}
