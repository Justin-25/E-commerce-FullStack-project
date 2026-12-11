import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError, unwrap } from "@/api/client";
import { saveFile } from "@/lib/download";
import { filenameFrom } from "../orders/ordersState";
import type { SellerPayouts } from "./payoutsState";

/** One key, one shape: ["seller-payouts", page] is a SellerPayouts (the balances, the account and one page of history). */
export const payoutsKey = (page: number) => ["seller-payouts", page] as const;
const ALL = ["seller-payouts"] as const;

/**
 * The Payouts page. Money is released as orders are delivered, so it's fetched again each time the page opens (the
 * last numbers show at once and update). Another history page keeps the last one on screen (dimmed) until it's in.
 */
export function useSellerPayouts(page: number) {
  return useQuery({
    queryKey: payoutsKey(page),
    queryFn: async (): Promise<SellerPayouts> => unwrap(api.GET("/api/v1/seller/payouts", { params: { query: { page } } })),
    staleTime: 0,
    placeholderData: keepPreviousData
  });
}

/**
 * "Request payout". The answer is page 1 with the new payout first, so it goes straight into the cache; other pages
 * are fetched again. A refusal (409: a payout is already on its way, under ₱100, …) means the page was out of date,
 * so it's fetched again too.
 */
export function useRequestPayout() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (): Promise<SellerPayouts> => unwrap(api.POST("/api/v1/seller/payouts")),
    onSuccess: (data) => {
      client.setQueryData(payoutsKey(1), data);
      void client.invalidateQueries({ queryKey: ALL, predicate: (q) => q.queryKey[1] !== 1 });
      void client.invalidateQueries({ queryKey: ["seller-dashboard"] });
    },
    onError: (err) => {
      if (err instanceof ApiError && err.status === 409) void client.invalidateQueries({ queryKey: ALL });
    }
  });
}

/**
 * "Download statements": one month's ledger as a spreadsheet, saved under the API's name for it. Like "Export CSV" on
 * Orders, it goes through the API client, so an expired sign-in is refreshed first and a refusal becomes a message.
 */
export async function downloadStatement(month: string): Promise<string> {
  const result = await api.GET("/api/v1/seller/payouts/statement", { params: { query: { month } }, parseAs: "blob" });
  const blob = await unwrap(Promise.resolve(result));
  const filename = filenameFrom(result.response.headers.get("content-disposition"), `vendora-statement-${month}.csv`);
  saveFile(blob, filename);
  return filename;
}
