import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { api, unwrap } from "@/api/client";
import type { ListView } from "../parts/listView";
import type { ByHand, PayoutAccount, PayoutList, PayoutTab, RefundList, RefundTab } from "./moneyState";

// One key, one shape: the two lists. Account numbers are never kept here, only on the page while they're on show.
const PAYOUTS = ["admin-payouts"] as const;
const REFUNDS = ["admin-refunds"] as const;
/** What the dashboard counts ("41 payouts in progress") changes with every decision. */
const DASHBOARD = ["admin-dashboard"] as const;

/** Several Finance admins work on the same lists, so they're fetched again whenever they open (the last one shows meanwhile). */
export function usePayouts(view: ListView<PayoutTab>) {
  return useQuery({
    queryKey: [...PAYOUTS, view.tab, view.q, view.page],
    queryFn: async (): Promise<PayoutList> => unwrap(api.GET("/api/v1/admin/payouts", { params: { query: { tab: view.tab, q: view.q || undefined, page: view.page } } })),
    staleTime: 0,
    placeholderData: keepPreviousData
  });
}

export function useRefunds(view: ListView<RefundTab>) {
  return useQuery({
    queryKey: [...REFUNDS, view.tab, view.q, view.page],
    queryFn: async (): Promise<RefundList> => unwrap(api.GET("/api/v1/admin/refunds", { params: { query: { tab: view.tab, q: view.q || undefined, page: view.page } } })),
    staleTime: 0,
    placeholderData: keepPreviousData
  });
}

export function usePayoutActions() {
  const client = useQueryClient();
  return useMemo(() => {
    /** After a decision, or when another admin was faster. */
    const refresh = () => {
      void client.invalidateQueries({ queryKey: PAYOUTS });
      void client.invalidateQueries({ queryKey: DASHBOARD });
    };
    const path = (payoutId: string) => ({ params: { path: { payoutId } } });
    return {
      refresh,
      showAccount: async (payoutId: string): Promise<PayoutAccount> => (await unwrap(api.POST("/api/v1/admin/payouts/{payoutId}/account", path(payoutId)))).account,
      markPaid: async (payoutId: string, transferReference: string) => {
        const { payout } = await unwrap(api.POST("/api/v1/admin/payouts/{payoutId}/paid", { ...path(payoutId), body: { transferReference } }));
        refresh();
        return payout;
      },
      markFailed: async (payoutId: string, reason: string) => {
        const { payout } = await unwrap(api.POST("/api/v1/admin/payouts/{payoutId}/failed", { ...path(payoutId), body: { reason } }));
        refresh();
        return payout;
      }
    };
  }, [client]);
}

export function useRefundActions() {
  const client = useQueryClient();
  return useMemo(() => {
    const refresh = () => {
      void client.invalidateQueries({ queryKey: REFUNDS });
      void client.invalidateQueries({ queryKey: DASHBOARD });
    };
    const path = (refundId: string) => ({ params: { path: { refundId } } });
    return {
      refresh,
      retry: async (refundId: string) => {
        const answer = await unwrap(api.POST("/api/v1/admin/refunds/{refundId}/retry", path(refundId)));
        refresh();
        return answer;
      },
      markRefunded: async (refundId: string, body: ByHand) => {
        const { refund } = await unwrap(api.POST("/api/v1/admin/refunds/{refundId}/refunded", { ...path(refundId), body }));
        refresh();
        return refund;
      }
    };
  }, [client]);
}
