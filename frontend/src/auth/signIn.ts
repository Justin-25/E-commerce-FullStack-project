import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { api, unwrap } from "@/api/client";
import type { components } from "@/api/schema";
import { takeRememberedNext } from "./authUtils";
import { meKey } from "./session";

/** What sign-in, verify-email, reset-password, two-step and Google link answer: signed in, or one more step. */
export type SignInStep = components["schemas"]["SignedIn"] | components["schemas"]["TwoFactorStep"];

/** The API's step names → the ?step= the sign-in page shows (the same names the Google callback redirects with). */
const STEP: Record<components["schemas"]["TwoFactorStep"]["status"], string> = {
  two_factor_required: "two-factor",
  two_factor_setup_required: "two-factor-setup",
  google_link_required: "google-link"
};

/** The sign-in page for one more step, keeping where to go afterwards. */
export const stepUrl = (step: string, next: string) => `/sign-in?step=${step}${next !== "/" ? `&next=${encodeURIComponent(next)}` : ""}`;

/**
 * After any sign-in answer: signed in → the user goes into the ["me"] cache (the header greets them at once) and the
 * page moves on to `next`; otherwise → the step's page. Other cached data was loaded signed out, so it's refreshed.
 */
export function useFinishSignIn(next: string) {
  const client = useQueryClient();
  const navigate = useNavigate();
  return (step: SignInStep) => {
    if ("user" in step) {
      takeRememberedNext(); // a Google attempt abandoned earlier mustn't redirect later
      client.setQueryData(meKey, step.user);
      void client.invalidateQueries({ predicate: (q) => q.queryKey[0] !== meKey[0] });
      navigate(next, { replace: true });
      return;
    }
    navigate(stepUrl(STEP[step.status], next));
  };
}

/** Whether "Continue with Google" works on this server. Assumed yes until the API says no, so the button doesn't pop in late. */
export function useGoogleEnabled(): boolean {
  const query = useQuery({
    queryKey: ["auth", "google"],
    queryFn: async () => (await unwrap(api.GET("/api/v1/auth/google"))).enabled,
    staleTime: 10 * 60_000,
    retry: false
  });
  return query.data !== false;
}
