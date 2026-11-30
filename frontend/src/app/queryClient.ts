import { QueryClient } from "@tanstack/react-query";
import { ApiError } from "@/api/client";

/**
 * Server data lives in TanStack Query. Defaults chosen for this API:
 * - no retry for answers that won't change on a retry (4xx: validation, not found, forbidden); up to 2 for outages;
 * - no refetch when the window regains focus: the API sleeps on Render's free plan and the database counts its
 *   compute hours, so data is refetched when a page needs it, not on every tab switch.
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: false,
        retry: (count, err) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 2
      },
      mutations: { retry: false }
    }
  });
}
