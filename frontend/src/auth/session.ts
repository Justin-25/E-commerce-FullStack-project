import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { ApiError, api, onSignedOut, unwrap } from "@/api/client";
import type { components } from "@/api/schema";

export type User = components["schemas"]["User"];

/** One cache key, one data shape (the Tooth Fairy lesson): ["me"] always holds User | null, never the raw response. */
export const meKey = ["me"] as const;

export const meQuery = queryOptions({
  queryKey: meKey,
  queryFn: async (): Promise<User | null> => {
    try {
      return (await unwrap(api.GET("/api/v1/auth/me"))).user;
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return null;
      throw err;
    }
  },
  staleTime: 5 * 60_000
});

/** The signed-in user, or null when signed out (a 401 is an answer here, not an error); undefined until that's known. */
export const useMe = () => useQuery(meQuery);

/** When a refresh says the session ended (another device signed out, password changed…), show the app signed out. */
export function useSignedOutSync(): void {
  const client = useQueryClient();
  useEffect(() => onSignedOut(() => client.setQueryData(meKey, null)), [client]);
}
