import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ApiError, api, unwrap } from "@/api/client";
import type { SignInStep } from "@/auth/signIn";

/** What turning it on answers: the codes, plus the sign-in when a seller or admin did it while signing in. */
export type TwoStepOn = { backupCodes: string[]; signedIn?: Extract<SignInStep, { user: unknown }> };

/**
 * Two-step set-up, the same beside the account menu and during a seller's or admin's sign-in: the API makes a secret
 * (the QR code and the typed key), and the first right code turns it on. `code` says what went wrong when the API
 * refuses: REAUTH_REQUIRED (confirm first), CHALLENGE_EXPIRED or UNAUTHORIZED (the sign-in step is over).
 */
export function useTwoStepSetup({ onOn, onRefused }: { onOn: (on: TwoStepOn) => void; onRefused: (code: string) => boolean }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string>();

  const enable = useMutation({
    mutationFn: async (): Promise<TwoStepOn> => {
      const answer = await unwrap(api.POST("/api/v1/auth/2fa/enable", { body: { code } }));
      const backupCodes = (answer as { backupCodes?: string[] }).backupCodes ?? [];
      return "user" in answer ? { backupCodes, signedIn: answer } : { backupCodes };
    },
    onSuccess: onOn,
    onError: (err) => {
      if (!(err instanceof ApiError)) return setError("Something went wrong. Please try again.");
      if (onRefused(err.code)) return;
      setError(err.field("code") ?? err.message);
    }
  });

  // A query, so one page visit asks once even when React mounts it twice (asking again replaces the secret, and the QR
  // code on screen would stop matching). Never refetched by itself, and forgotten as soon as the page is left.
  const setup = useQuery({
    queryKey: ["two-step-setup"],
    queryFn: () => unwrap(api.POST("/api/v1/auth/2fa/setup")),
    enabled: !enable.isSuccess, // on: finishing a sign-in refreshes every query, and this one would start a new set-up
    staleTime: Infinity,
    gcTime: 0,
    retry: false
  });

  return {
    setup,
    setupError: setup.error instanceof ApiError ? setup.error.code : setup.error ? "UNKNOWN" : undefined,
    busy: enable.isPending,
    /** Sends the same code again, e.g. after confirming. */
    retry: () => enable.mutate(),
    submit: () => {
      if (code.length !== 6) return setError("Enter the 6-digit code from the app");
      setError(undefined);
      enable.mutate();
    },
    field: {
      value: code,
      error,
      onChange: (v: string) => {
        setCode(v);
        setError(undefined);
      }
    }
  };
}
