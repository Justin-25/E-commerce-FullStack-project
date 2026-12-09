import { useQuery } from "@tanstack/react-query";

/** One key, one shape: how many items from before signing in couldn't all be added (the Cart page explains), or null. */
export const mergeNoticeKey = ["cart-merge-notice"] as const;
export type MergeNotice = { changed: number } | null;

/** Set by CartSync after a merge; the Cart page shows it until dismissed. */
export function useMergeNotice() {
  return useQuery<MergeNotice>({ queryKey: mergeNoticeKey, queryFn: () => null, staleTime: Infinity, gcTime: Infinity });
}
