import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { api, unwrap } from "@/api/client";
import type { AccountToCheck, Application, ApplicationList, ApplicationTab } from "./approvalsState";

// One key, one shape: the lists are ApplicationLists, an application is an Application, the accounts a plain array.
const LISTS = ["admin-applications"] as const;
export const applicationKey = (storeId: string) => ["admin-application", storeId] as const;
const ACCOUNTS = ["admin-payout-accounts"] as const;
/** What the dashboard counts ("12 seller applications") changes with every decision. */
const DASHBOARD = ["admin-dashboard"] as const;

/** Several admins work on the same queue, so it's fetched again whenever it opens (the last list shows meanwhile). */
export function useApplications(view: { tab: ApplicationTab; q: string; page: number }, enabled: boolean) {
  return useQuery({
    queryKey: [...LISTS, view.tab, view.q, view.page],
    queryFn: async (): Promise<ApplicationList> => unwrap(api.GET("/api/v1/admin/applications", { params: { query: { tab: view.tab, q: view.q || undefined, page: view.page } } })),
    staleTime: 0,
    placeholderData: keepPreviousData,
    enabled
  });
}

export function useApplication(storeId: string | undefined) {
  return useQuery({
    queryKey: applicationKey(storeId ?? ""),
    queryFn: async (): Promise<Application> => (await unwrap(api.GET("/api/v1/admin/applications/{storeId}", { params: { path: { storeId: storeId! } } }))).application,
    staleTime: 0,
    enabled: storeId !== undefined
  });
}

export function usePayoutAccounts() {
  return useQuery({
    queryKey: ACCOUNTS,
    queryFn: async (): Promise<AccountToCheck[]> => (await unwrap(api.GET("/api/v1/admin/payout-accounts"))).items,
    staleTime: 0
  });
}

/** The decisions and the private looks. Each look is in the audit log, so History is fetched again after it. */
export function useApprovalActions() {
  const client = useQueryClient();
  return useMemo(() => {
    const refresh = () => {
      void client.invalidateQueries({ queryKey: LISTS });
      void client.invalidateQueries({ queryKey: DASHBOARD });
    };
    const decided = async (call: Promise<{ application: Application }>) => {
      const { application } = await call;
      client.setQueryData(applicationKey(application.storeId), application);
      refresh();
      return application;
    };
    const reload = (storeId: string) => void client.invalidateQueries({ queryKey: applicationKey(storeId) });
    return {
      approve: (storeId: string, note: string) => decided(unwrap(api.POST("/api/v1/admin/applications/{storeId}/approve", { params: { path: { storeId } }, body: note ? { note } : {} }))),
      requestChanges: (storeId: string, note: string) => decided(unwrap(api.POST("/api/v1/admin/applications/{storeId}/request-changes", { params: { path: { storeId } }, body: { note } }))),
      reject: (storeId: string, note: string) => decided(unwrap(api.POST("/api/v1/admin/applications/{storeId}/reject", { params: { path: { storeId } }, body: { note } }))),
      /** Another admin was faster: show how things are now. */
      refused: (storeId: string) => {
        reload(storeId);
        refresh();
      },
      showTin: async (storeId: string) => {
        const { tin } = await unwrap(api.POST("/api/v1/admin/applications/{storeId}/tin", { params: { path: { storeId } } }));
        reload(storeId);
        return tin;
      },
      documentLink: async (storeId: string, documentId: string) => {
        const { url } = await unwrap(api.POST("/api/v1/admin/applications/{storeId}/documents/{documentId}/link", { params: { path: { storeId, documentId } } }));
        reload(storeId);
        return url;
      },
      showNumber: async (storeId: string) => (await unwrap(api.POST("/api/v1/admin/payout-accounts/{storeId}/number", { params: { path: { storeId } } }))).accountNumber,
      /** `changedAt` says which account was checked: one the seller saved since is refused. Answers with those still waiting. */
      verifyAccount: async ({ storeId, changedAt }: Pick<AccountToCheck, "storeId" | "changedAt">) => {
        const { items } = await unwrap(api.POST("/api/v1/admin/payout-accounts/{storeId}/verify", { params: { path: { storeId } }, body: { changedAt } }));
        client.setQueryData(ACCOUNTS, items);
        void client.invalidateQueries({ queryKey: DASHBOARD });
        return items;
      },
      reloadAccounts: () => void client.invalidateQueries({ queryKey: ACCOUNTS })
    };
  }, [client]);
}
