import { useMutation } from "@tanstack/react-query";
import { api, unwrap } from "@/api/client";

/**
 * "Sign out": the API revokes this device's sign-in and clears the cookies; then the browser loads the home page fresh.
 * A full page load (not an in-app navigation) forgets everything kept in memory for this person at once (orders,
 * addresses, the CSRF token…), so the next person on a shared computer sees none of it, and an account page can't
 * notice "signed out" before the move home and bounce to "Sign in". If the API can't be reached, nothing changes here
 * and the caller shows that the person is still signed in.
 */
export function useSignOut() {
  return useMutation({
    mutationFn: () => unwrap(api.POST("/api/v1/auth/logout")),
    onSuccess: () => window.location.assign("/")
  });
}

/** What AccountLayout hands to its pages: its own sign-out, so the menu page shares the one "still signed in" Modal. */
export type AccountOutlet = { signOut: ReturnType<typeof useSignOut> };
