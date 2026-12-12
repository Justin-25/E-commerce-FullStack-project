import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { api, unwrap } from "@/api/client";
import { saveFile } from "@/lib/download";
import { filenameFrom } from "@/pages/seller/orders/ordersState";
import { STORE_LISTS, STORE_RECORDS, USER_LISTS, userKey } from "../parts/keys";
import type { AdminUser, UserList, UsersView } from "./usersState";

/** One page of the list. Fetched again whenever it opens (locks end by themselves); the last page shows meanwhile. */
export function useUsers(view: UsersView) {
  return useQuery({
    queryKey: [...USER_LISTS, view.tab, view.q, view.page],
    queryFn: async (): Promise<UserList> => unwrap(api.GET("/api/v1/admin/users", { params: { query: { tab: view.tab, q: view.q || undefined, page: view.page } } })),
    staleTime: 0,
    placeholderData: keepPreviousData
  });
}

export function useUser(userId: string) {
  return useQuery({
    queryKey: userKey(userId),
    queryFn: async (): Promise<AdminUser> => (await unwrap(api.GET("/api/v1/admin/users/{userId}", { params: { path: { userId } } }))).user,
    staleTime: 0
  });
}

/** "Export CSV": the tab and search's accounts, saved under the API's name for the file. Each export is in the audit log. */
export async function downloadUsers(view: UsersView): Promise<string> {
  const result = await api.POST("/api/v1/admin/users/export", { body: { tab: view.tab, ...(view.q ? { q: view.q } : {}) }, parseAs: "blob" });
  // The generated type says text (the API sends text/csv); parseAs makes it a Blob, so the bytes stay as they came.
  const blob = (await unwrap(Promise.resolve(result))) as unknown as Blob;
  const filename = filenameFrom(result.response.headers.get("content-disposition"), "vendora-users.csv");
  saveFile(blob, filename);
  return filename;
}

/** Support's decisions about an account. Each answers with the account as it is now. */
export function useUserActions(userId: string) {
  const client = useQueryClient();
  return useMemo(() => {
    const refreshAround = () => {
      void client.invalidateQueries({ queryKey: USER_LISTS });
      // Suspending or reactivating takes the store down, or brings it back.
      void client.invalidateQueries({ queryKey: STORE_LISTS });
      void client.invalidateQueries({ queryKey: STORE_RECORDS });
    };
    const decided = async (call: Promise<{ user: AdminUser }>) => {
      const { user } = await call;
      client.setQueryData(userKey(userId), user);
      refreshAround();
      return user;
    };
    const path = { params: { path: { userId } } };
    return {
      suspend: (reason: string) => decided(unwrap(api.POST("/api/v1/admin/users/{userId}/suspend", { ...path, body: { reason } }))),
      reactivate: () => decided(unwrap(api.POST("/api/v1/admin/users/{userId}/reactivate", path))),
      resetTwoStep: (identityCheck: string) => decided(unwrap(api.POST("/api/v1/admin/users/{userId}/two-factor-reset", { ...path, body: { identityCheck } }))),
      /** Another admin was faster: show how things are now. */
      refused: () => {
        void client.invalidateQueries({ queryKey: userKey(userId) });
        refreshAround();
      }
    };
  }, [client, userId]);
}
