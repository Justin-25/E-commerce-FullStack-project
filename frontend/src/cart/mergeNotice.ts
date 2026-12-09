import { useQuery } from "@tanstack/react-query";

/**
 * One key, one shape: how many items couldn't all be added to the cart (the Cart page explains), or null. They came
 * from before signing in, or from an order (Buy again) when `order` is its number.
 */
export const mergeNoticeKey = ["cart-merge-notice"] as const;
export type MergeNotice = { changed: number; order?: string } | null;

/** Set by CartSync after a merge and by Buy again; the Cart page shows it until dismissed. */
export function useMergeNotice() {
  return useQuery<MergeNotice>({ queryKey: mergeNoticeKey, queryFn: () => null, staleTime: Infinity, gcTime: Infinity });
}
