import { useQuery } from "@tanstack/react-query";
import { api, unwrap } from "@/api/client";
import type { components } from "@/api/schema";

export type CategoryNode = components["schemas"]["CategoryNode"];

/** The category tree (the API caches it for 5 minutes, so the browser does too). ["categories"] always holds CategoryNode[]. */
export function useCategories() {
  return useQuery({
    queryKey: ["categories"],
    queryFn: async (): Promise<CategoryNode[]> => (await unwrap(api.GET("/api/v1/categories"))).categories,
    staleTime: 5 * 60_000
  });
}
