import { useMutation } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Navigate, useLocation, useNavigate, useSearchParams } from "react-router";
import { ApiError, api, unwrap } from "@/api/client";
import { formatCountdown, rememberVerifyEmail, safeNext, withNext } from "@/auth/authUtils";
import { useMe } from "@/auth/session";
import { useFinishSignIn } from "@/auth/signIn";
import { Alert } from "@/components/ui/Alert";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { FormField } from "@/components/ui/FormField";
import { PasswordField } from "@/components/ui/PasswordField";
import { useCountdown } from "@/lib/useCountdown";
import { ConnectGoogleForm } from "./ConnectGoogleForm";
import { AuthHead, FormError, GoogleSignIn, LinkRow, TextLink } from "./parts";
import { TwoStepForm } from "./TwoStepForm";

/** What the Google callback's `?error=` codes mean (the API's GoogleFlowError codes for signing in). */
const GOOGLE_ERRORS: Record<string, string> = {
  google_failed: "Google sign-in didn't work this time. Please try again.",
  google_unavailable: "Google sign-in isn't available right now. Please use your email and password.",
  google_email_unverified: "Google hasn't verified the email on that Google account, so it can't be used to sign in.",
  google_account_mismatch: "This email's Vendora account is connected to a different Google account. Sign in with that Google account or with your password.",
  account_suspended: "This account is suspended. If you think that's a mistake, contact Vendora support."
};

/**
 * /sign-in (Figma "Sign In", "Sign In · Locked", "Sign In · Error"), and the steps after a right password, which the
 * API and the Google callback send here as ?step=: the two-step code, connecting Google, two-step set-up.
 */
export default function SignInPage() {
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"));
  const step = params.get("step");
  if (step === "two-factor") return <TwoStepForm next={next} />;
  if (step === "google-link") return <ConnectGoogleForm next={next} />;
  if (step === "two-factor-setup") return <SetUpTwoStepLater />;
  return <PasswordSignIn next={next} googleError={params.get("error")} />;
}

type Errors = { email?: string; password?: string; form?: string };

function PasswordSignIn({ next, googleError }: { next: string; googleError: string | null }) {
  const me = useMe();
  const navigate = useNavigate();
  const location = useLocation();
  const finish = useFinishSignIn(next);
  const notice = (location.state as { notice?: string } | null)?.notice;
  const [email, setEmail] = useState(() => (location.state as { email?: string } | null)?.email ?? "");
  const [password, setPassword] = useState("");
  const [keepSignedIn, setKeepSignedIn] = useState(true);
  const [errors, setErrors] = useState<Errors>({});
  const [pause, setPause] = useState<{ until: number; minutes: number } | null>(null);
  const pausedFor = useCountdown(pause?.until ?? null);
  const paused = pausedFor > 0;

  const login = useMutation({
    mutationFn: () => unwrap(api.POST("/api/v1/auth/login", { body: { email: email.trim(), password, keepSignedIn } })),
    onSuccess: finish,
    onError: (err) => {
      if (!(err instanceof ApiError)) return setErrors({ form: "Something went wrong. Please try again." });
      if (err.code === "INVALID_CREDENTIALS") {
        const left = Number(err.details.attemptsLeft);
        const more = left >= 1 ? ` ${left} ${left === 1 ? "attempt" : "attempts"} left before a 15-minute pause.` : "";
        return setErrors({ password: `Email or password is incorrect.${more}` });
      }
      if (err.code === "ACCOUNT_LOCKED") {
        const seconds = Number(err.details.retryAfterSeconds) || 900;
        setErrors({});
        return setPause({ until: Date.now() + seconds * 1000, minutes: Math.ceil(seconds / 60) });
      }
      if (err.code === "EMAIL_NOT_VERIFIED") {
        // The password was right; the API has emailed a new code (unless one went out in the last minute).
        rememberVerifyEmail(email.trim());
        return navigate(withNext("/verify-email", next), { state: { email: email.trim(), keepSignedIn } });
      }
      if (err.code === "VALIDATION_ERROR" && err.fields.length) return setErrors({ email: err.field("email"), password: err.field("password") });
      setErrors({ form: err.message }); // suspended, too many requests, can't reach the server…
    }
  });

  if (me.data) return <Navigate to={next} replace />;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const missing: Errors = { email: email.trim() ? undefined : "Enter your email address", password: password ? undefined : "Enter your password" };
    setErrors(missing);
    if (!missing.email && !missing.password) login.mutate();
  };

  return (
    <form onSubmit={submit} noValidate className="contents">
      {paused && (
        <Alert tone="danger" title="Too many sign-in attempts">
          For your security, sign-in for this account is paused for {formatCountdown(pausedFor)}. You can reset your password now instead.
        </Alert>
      )}
      {/* Said once when the pause starts (the box above counts down every second, which shouldn't be read out each time). */}
      <p role="status" className="sr-only">
        {pause ? `Sign-in is paused for ${pause.minutes} ${pause.minutes === 1 ? "minute" : "minutes"}.` : ""}
      </p>
      {googleError && <FormError>{GOOGLE_ERRORS[googleError] ?? GOOGLE_ERRORS.google_failed}</FormError>}
      {notice === "expired" && <Alert title="Please sign in again">That took a while, so for your security the sign-in started over.</Alert>}
      <AuthHead title="Welcome back">Sign in to track orders, chat with Vendora AI and check out faster.</AuthHead>
      <GoogleSignIn label="Continue with Google" divider="or sign in with email" next={next} keepSignedIn={keepSignedIn} />
      {errors.form && <FormError>{errors.form}</FormError>}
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
      <PasswordField
        label="Password"
        autoComplete="current-password"
        value={password}
        onChange={(e) => {
          setPassword(e.target.value);
          setErrors((x) => ({ ...x, password: undefined }));
        }}
        error={errors.password}
        action={
          <TextLink to="/forgot-password" state={{ email: email.trim() }}>
            Forgot password?
          </TextLink>
        }
      />
      <Checkbox label="Keep me signed in on this device" checked={keepSignedIn} onChange={(e) => setKeepSignedIn(e.target.checked)} />
      {paused ? (
        <>
          <Button variant="primary" size="l" fullWidth disabled>
            Try again in {formatCountdown(pausedFor)}
          </Button>
          <ButtonLink to="/forgot-password" state={{ email: email.trim() }} variant="outline" size="l" fullWidth icon="key">
            Reset password instead
          </ButtonLink>
        </>
      ) : (
        <Button type="submit" variant="primary" size="l" fullWidth busy={login.isPending}>
          Sign in
        </Button>
      )}
      <LinkRow text="New to Vendora?">
        <TextLink to={withNext("/sign-up", next)}>Create an account</TextLink>
      </LinkRow>
    </form>
  );
}

/** Sellers and admins must turn on two-step verification before signing in; its set-up screen comes with F2b. */
function SetUpTwoStepLater() {
  return (
    <>
      <AuthHead icon="shield-check" title="Set up two-step verification">
        Seller and admin accounts need two-step verification before they can sign in. Setting it up from here arrives in the next update of the
        website.
      </AuthHead>
      <ButtonLink to="/sign-in" variant="outline" size="l" fullWidth>
        Back to sign in
      </ButtonLink>
    </>
  );
}
