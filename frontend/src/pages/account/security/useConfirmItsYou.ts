import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { ApiError, api, unwrap } from "@/api/client";
import type { components } from "@/api/schema";
import { attemptsNote, problem } from "./securityApi";

type Method = components["schemas"]["ConfirmStatus"]["method"];
const RESEND_AFTER_MS = 60_000;
const sendCode = () => unwrap(api.POST("/api/v1/auth/confirm/send-code"));

/**
 * "Confirm it's you" before a sensitive change. The API decides the proof: the authenticator app's code, the password,
 * or (for accounts without a password) a code it emails. A confirmation lasts 10 minutes on this device, so `begin`
 * says when nothing needs to be asked. The API refuses the change itself without it; this only asks at the right time.
 */
export function useConfirmItsYou() {
  const [method, setMethod] = useState<Method>("password");
  const [sentTo, setSentTo] = useState("");
  const [resendAt, setResendAt] = useState<number | null>(null);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string>();

  const begin = useMutation({
    mutationFn: async () => {
      const status = await unwrap(api.GET("/api/v1/auth/confirm"));
      // Almost run out counts as not confirmed: it would end while the next step is being filled in.
      const confirmed = status.confirmed && (status.expiresInSeconds ?? 0) > 60;
      const code = !confirmed && status.method === "email" ? await sendCode() : null;
      return { method: status.method, confirmed, sentTo: code?.email ?? "" };
    },
    onSuccess: (r) => {
      setMethod(r.method);
      setSentTo(r.sentTo);
      setResendAt(r.sentTo ? Date.now() + RESEND_AFTER_MS : null);
      setValue("");
      setError(undefined);
    }
  });

  const resend = useMutation({
    mutationFn: sendCode,
    onSuccess: (r) => {
      setSentTo(r.email);
      setResendAt(Date.now() + RESEND_AFTER_MS);
      setValue("");
      setError(undefined);
    },
    onError: (err) => setError(problem(err))
  });

  const check = useMutation({
    mutationFn: () => unwrap(api.POST("/api/v1/auth/confirm", { body: method === "password" ? { password: value } : { code: value } })),
    onError: (err) => {
      if (!(err instanceof ApiError)) return setError(problem(err));
      if (err.code === "INVALID_CODE") return setError("That code isn't right, or it has expired.");
      const field = err.field("password") ?? err.field("code");
      setError(field ? field + attemptsNote(err) : err.message);
    }
  });

  /** Checks the field, then asks the API; `onConfirmed` runs only after it agreed. */
  const submit = (onConfirmed: () => void) => {
    if (method === "password" ? !value : value.length !== 6) {
      return setError(method === "password" ? "Enter your password" : "Enter the 6-digit code");
    }
    setError(undefined);
    check.mutate(undefined, { onSuccess: onConfirmed });
  };

  const proof = { app: "enter the 6-digit code from your authenticator app", password: "enter your password again", email: "" }[method];
  const describe = (why: string) =>
    method === "email"
      ? `Your account signs in with Google, so we emailed a 6-digit code to ${sentTo}. Enter it to ${why}. We ask for this before sensitive changes.`
      : `To ${why}, ${proof}. We ask for this before sensitive changes.`;

  return {
    begin,
    submit,
    describe,
    busy: check.isPending || resend.isPending,
    fields: {
      method,
      value,
      error,
      resendAt,
      onChange: (v: string) => {
        setValue(v);
        setError(undefined);
      },
      onResend: () => resend.mutate()
    }
  };
}

export type ConfirmFieldsProps = ReturnType<typeof useConfirmItsYou>["fields"];
