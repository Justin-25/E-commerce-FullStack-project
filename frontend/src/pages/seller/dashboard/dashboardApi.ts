import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { api, unwrap } from "@/api/client";
import type { Period, SellerDashboard } from "./dashboardState";

/** One key, one shape: ["seller-dashboard", period] is a SellerDashboard. */
export const dashboardKey = (period: Period) => ["seller-dashboard", period] as const;

/**
 * Seller Center's dashboard for the last 7 or 30 days. It's a summary of everything else (orders shipped, stock
 * changed), so it's fetched again each time it opens: the last numbers show at once and update when the new ones
 * arrive. Switching the period keeps the old numbers on screen (dimmed) until the new ones are in.
 */
export function useSellerDashboard(period: Period) {
  return useQuery({
    queryKey: dashboardKey(period),
    queryFn: async (): Promise<SellerDashboard> => unwrap(api.GET("/api/v1/seller/dashboard", { params: { query: { period } } })),
    staleTime: 0,
    placeholderData: keepPreviousData
  });
}
