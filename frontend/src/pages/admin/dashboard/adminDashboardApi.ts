import { useQuery } from "@tanstack/react-query";
import { api, unwrap } from "@/api/client";
import type { AdminDashboard } from "./adminDashboardState";

/**
 * Admin's dashboard (one key, one shape: ["admin-dashboard"] is an AdminDashboard). It counts what waits for a person,
 * so it's fetched again each time it opens: the last numbers show at once and update when the new ones arrive.
 */
export function useAdminDashboard() {
  return useQuery({
    queryKey: ["admin-dashboard"],
    queryFn: async (): Promise<AdminDashboard> => unwrap(api.GET("/api/v1/admin/dashboard")),
    staleTime: 0
  });
}
