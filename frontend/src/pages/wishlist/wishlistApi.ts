import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap } from "@/api/client";
import type { components } from "@/api/schema";

export type EmailPreferences = components["schemas"]["EmailPreferences"];

// One key, one shape (project rule): ["notifications", "preferences"] → EmailPreferences (the signed-in shopper's own).
const preferencesKey = ["notifications", "preferences"] as const;

/**
 * The price-drop email switch. It changes at once and changes back if the server refuses (the page then says so next to
 * it). The emails themselves come from the API's price-drop job, at most one a day.
 */
export function useEmailPreferences() {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: preferencesKey,
    queryFn: async (): Promise<EmailPreferences> => unwrap(api.GET("/api/v1/notifications/preferences"))
  });
  const change = useMutation({
    mutationKey: preferencesKey,
    mutationFn: (priceDrops: boolean) => unwrap(api.PUT("/api/v1/notifications/preferences", { body: { priceDrops } })),
    onMutate: async (priceDrops) => {
      await client.cancelQueries({ queryKey: preferencesKey });
      const before = client.getQueryData<EmailPreferences>(preferencesKey);
      client.setQueryData<EmailPreferences>(preferencesKey, { priceDrops });
      return { before };
    },
    onError: (_err, _priceDrops, context) => client.setQueryData(preferencesKey, context?.before),
    onSuccess: (answer) => {
      // Only the last of several quick presses decides what shows (an earlier answer would flip the switch back).
      if (client.isMutating({ mutationKey: preferencesKey }) === 1) client.setQueryData(preferencesKey, answer);
    }
  });
  return {
    query,
    set: (priceDrops: boolean) => change.mutate(priceDrops),
    failed: change.isError
  };
}
