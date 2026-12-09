import { useQuery } from "@tanstack/react-query";
import { api, unwrap } from "@/api/client";
import type { Address } from "./addressUtils";

/** One cache key, one shape: ["addresses"] is always Address[] (default first, then newest), as the API sorts it. */
export const addressesKey = ["addresses"] as const;
export const MAX_ADDRESSES = 10;

/** `enabled: false` for signed-out visitors (the header's "Deliver to" asks only when someone is signed in). */
export function useAddresses({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({ queryKey: addressesKey, enabled, queryFn: async (): Promise<Address[]> => (await unwrap(api.GET("/api/v1/addresses"))).addresses });
}

/** Above the phone tab bar (StoreLayout keeps the same space for it); in the page from 1024px. */
export const PHONE_BAR = "sticky bottom-[calc(3.75rem+max(1.5rem,env(safe-area-inset-bottom)))] z-10 -mx-4 border-t border-border-default bg-bg-page px-4 py-3 md:-mx-6 md:px-6 lg:hidden";
