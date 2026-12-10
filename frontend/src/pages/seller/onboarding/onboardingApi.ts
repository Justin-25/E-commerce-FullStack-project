import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap } from "@/api/client";
import { meKey } from "@/auth/session";
import type { Onboarding } from "./onboardingState";

/** One cache key, one shape: ["seller-store"] is always the whole onboarding answer (every change returns it whole). */
export const onboardingKey = ["seller-store"] as const;

/**
 * GET /seller/store: where this account is in "Open your store". Fetched each time the page opens (staleTime 0), so
 * coming back from turning on two-step, or from another device, shows the latest state.
 */
export function useOnboarding() {
  return useQuery({ queryKey: onboardingKey, queryFn: () => unwrap(api.GET("/api/v1/seller/store")), staleTime: 0 });
}

/** A change (save a step, add a document…): its answer replaces the cached state, so every step updates at once. */
export function useOnboardingChange<V>(change: (vars: V) => Promise<Onboarding>) {
  const client = useQueryClient();
  return useMutation({ mutationFn: change, onSuccess: (data) => client.setQueryData(onboardingKey, data) });
}

/**
 * After submitting, the account is a seller, but the sign-in pass still says shopper until it's renewed: one POST
 * /auth/refresh, which answers with the user and its new role. A failure is harmless: the user is read again, and the
 * next automatic renewal brings the role.
 */
export async function renewSession(client: ReturnType<typeof useQueryClient>): Promise<void> {
  const answer = await api.POST("/api/v1/auth/refresh").catch(() => null);
  if (answer?.data?.user) client.setQueryData(meKey, answer.data.user);
  else await client.invalidateQueries({ queryKey: meKey });
}
