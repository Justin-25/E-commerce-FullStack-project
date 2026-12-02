import { useMutation } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Navigate, useLocation, useSearchParams } from "react-router";
import { ApiError, api, unwrap } from "@/api/client";
import { formatCountdown, maskEmail, readVerifyEmail, rememberVerifyEmail, safeNext, withNext } from "@/auth/authUtils";
import { useMe } from "@/auth/session";
import { useFinishSignIn } from "@/auth/signIn";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { OtpInput } from "@/components/ui/OtpInput";
import { useCountdown } from "@/lib/useCountdown";
import { linkClass } from "./linkStyle";
import { AuthHead, FormError, LinkRow, TextLink } from "./parts";

/** The API sends at most one code a minute per address. */
const RESEND_AFTER_MS = 60_000;

/**
 * /verify-email (Figma "Verify Email"): the 6-digit code from the sign-up email (or from signing in before verifying).
 * The address comes from the previous page, or from this tab's storage after a reload; without either, it's asked for.
 */
export default function VerifyEmailPage() {
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"));
  const location = useLocation();
  const me = useMe();
  const finish = useFinishSignIn(next);
  const from = location.state as { email?: string; keepSignedIn?: boolean } | null;
  const [knownEmail] = useState(() => from?.email ?? readVerifyEmail() ?? "");
  const [email, setEmail] = useState(knownEmail);
  const [code, setCode] = useState("");
  const [errors, setErrors] = useState<{ email?: string; code?: string; form?: string }>({});
  const [resendAt, setResendAt] = useState<number | null>(() => (knownEmail ? Date.now() + RESEND_AFTER_MS : null)); // a code was just sent
  const [resent, setResent] = useState(false);
  const wait = useCountdown(resendAt);

  const verify = useMutation({
    mutationFn: () => unwrap(api.POST("/api/v1/auth/verify-email", { body: { email: email.trim(), code, keepSignedIn: from?.keepSignedIn ?? false } })),
    onSuccess: finish,
    onError: (err) => {
      if (!(err instanceof ApiError)) return setErrors({ form: "Something went wrong. Please try again." });
      if (err.code === "INVALID_CODE") return setErrors({ code: "That code isn't right, or it has expired. Check the latest email, or get a new code." });
      if (err.code === "VALIDATION_ERROR" && err.fields.length) return setErrors({ email: err.field("email"), code: err.field("code") });
      setErrors({ form: err.message });
    }
  });

  const resend = useMutation({
    mutationFn: () => unwrap(api.POST("/api/v1/auth/resend-verification", { body: { email: email.trim() } })),
    onSuccess: () => {
      rememberVerifyEmail(email.trim());
      setResendAt(Date.now() + RESEND_AFTER_MS);
      setResent(true);
      setCode("");
      setErrors({});
    },
    onError: (err) => setErrors({ form: err instanceof ApiError ? err.message : "Something went wrong. Please try again." })
  });

  if (me.data) return <Navigate to={next} replace />;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const found = { email: email.trim() ? undefined : "Enter the email address you signed up with", code: code.length === 6 ? undefined : "Enter the 6-digit code" };
    setErrors(found);
    if (!found.email && !found.code) verify.mutate();
  };

  const askResend = () => {
    if (!email.trim()) return setErrors({ email: "Enter the email address you signed up with" });
    resend.mutate();
  };

  return (
    <form onSubmit={submit} noValidate className="contents">
      <AuthHead icon="mail" title="Check your email">
        {knownEmail
          ? `We sent a 6-digit code to ${maskEmail(knownEmail)}. Enter it below — it expires in 10 minutes.`
          : "Enter the email address you signed up with and the 6-digit code we sent to it. Codes expire after 10 minutes."}
      </AuthHead>
      {errors.form && <FormError>{errors.form}</FormError>}
      {!knownEmail && (
        <FormField
          label="Email address"
          type="email"
          leadingIcon="mail"
          autoComplete="email"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            setErrors((x) => ({ ...x, email: undefined }));
          }}
          error={errors.email}
        />
      )}
      <OtpInput
        label="6-digit code from the email"
        value={code}
        onChange={(v) => {
          setCode(v);
          setErrors((x) => ({ ...x, code: undefined }));
        }}
        error={errors.code}
        autoFocus={Boolean(knownEmail)}
      />
      <p role="status" className="sr-only">
        {resent ? "We sent a new code. Older codes no longer work." : ""}
      </p>
      <Button type="submit" variant="primary" size="l" fullWidth busy={verify.isPending}>
        Verify email
      </Button>
      <LinkRow text="Didn't get the code?">
        {wait > 0 ? (
          <span className="type-label-s text-text-ai">Resend in {formatCountdown(wait)}</span>
        ) : (
          <button type="button" className={linkClass} onClick={askResend} disabled={resend.isPending}>
            Resend code
          </button>
        )}
      </LinkRow>
      <LinkRow>
        <TextLink to={withNext("/sign-up", next)}>Use a different email</TextLink>
      </LinkRow>
    </form>
  );
}
