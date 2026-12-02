import { useMutation } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Link, useLocation } from "react-router";
import { ApiError, api, unwrap } from "@/api/client";
import { formatCountdown } from "@/auth/authUtils";
import { Icon } from "@/components/icons/Icon";
import { Alert } from "@/components/ui/Alert";
import { Button, ButtonLink } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { useCountdown } from "@/lib/useCountdown";
import { linkClass } from "./linkStyle";
import { AuthHead, FormError, LinkRow } from "./parts";

const RESEND_AFTER_MS = 60_000;

/**
 * /forgot-password (Figma "Forgot Password" → "Forgot Password · Sent"). The API answers the same whether or not the
 * email has an account, so this page always says "if an account exists". The link in the email opens /reset-password.
 */
export default function ForgotPasswordPage() {
  const location = useLocation();
  const [email, setEmail] = useState(() => (location.state as { email?: string } | null)?.email ?? "");
  const [error, setError] = useState<string>();
  const [formError, setFormError] = useState<string>();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [resendAt, setResendAt] = useState<number | null>(null);
  const wait = useCountdown(resendAt);

  const send = useMutation({
    mutationFn: (to: string) => unwrap(api.POST("/api/v1/auth/forgot-password", { body: { email: to } })),
    onSuccess: (sent) => {
      setSentTo(sent.email);
      setResendAt(Date.now() + RESEND_AFTER_MS);
      setFormError(undefined);
    },
    onError: (err) => {
      if (err instanceof ApiError && err.code === "VALIDATION_ERROR" && err.field("email")) return setError(err.field("email"));
      setFormError(err instanceof ApiError ? err.message : "Something went wrong. Please try again.");
    }
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return setError("Enter your email address");
    setError(undefined);
    send.mutate(email.trim());
  };

  if (sentTo) {
    return (
      <>
        <AuthHead icon="mail" title="Check your inbox">
          Follow the link in the email to choose a new password.
        </AuthHead>
        {formError && <FormError>{formError}</FormError>}
        <Alert tone="success" title="Reset link sent" role="status">
          If an account exists for {sentTo}, you'll get a reset link in a few minutes. It expires in 30 minutes.
        </Alert>
        <ButtonLink to="/sign-in" variant="outline" size="l" fullWidth>
          Back to sign in
        </ButtonLink>
        <LinkRow text="Didn't get it?">
          {wait > 0 ? (
            <span className="type-label-s text-text-ai">Resend in {formatCountdown(wait)}</span>
          ) : (
            <button type="button" className={linkClass} onClick={() => send.mutate(sentTo)} disabled={send.isPending}>
              Resend link
            </button>
          )}
        </LinkRow>
      </>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="contents">
      <AuthHead icon="key" title="Reset your password">
        Enter the email you use for Vendora and we'll send you a link to reset your password.
      </AuthHead>
      {formError && <FormError>{formError}</FormError>}
      <FormField
        label="Email address"
        type="email"
        leadingIcon="mail"
        autoComplete="email"
        value={email}
        onChange={(e) => {
          setEmail(e.target.value);
          setError(undefined);
        }}
        error={error}
        autoFocus
      />
      <Button type="submit" variant="primary" size="l" fullWidth busy={send.isPending}>
        Send reset link
      </Button>
      <Link to="/sign-in" className="flex items-center gap-1.5 self-start type-label-s text-text-primary hover:underline">
        <Icon name="chevron-left" size={16} />
        Back to sign in
      </Link>
    </form>
  );
}
