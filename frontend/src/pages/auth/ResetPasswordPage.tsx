import { useMutation } from "@tanstack/react-query";
import { useEffect, useId, useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router";
import { ApiError, api, unwrap } from "@/api/client";
import { passwordStrength } from "@/auth/authUtils";
import { useFinishSignIn } from "@/auth/signIn";
import { Alert } from "@/components/ui/Alert";
import { Button, ButtonLink } from "@/components/ui/Button";
import { PasswordField } from "@/components/ui/PasswordField";
import { PasswordStrength } from "@/components/ui/PasswordStrength";
import { AuthHead, FormError } from "./parts";

/** The emailed link is /reset-password#token=…: after `#`, so the token never reaches a server or its logs. */
const tokenFromHash = (hash: string) => new URLSearchParams(hash.replace(/^#/, "")).get("token");

/**
 * /reset-password (Figma "Reset Password"). The token is read once, then taken out of the address bar, so it isn't
 * left in the browser's history or shown to someone looking at the screen. Success signs this device in (two-step
 * accounts get the code screen first) and signs every other device out.
 */
export default function ResetPasswordPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const finish = useFinishSignIn("/");
  const id = useId();
  const [token] = useState(() => tokenFromHash(location.hash));
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<{ password?: string; confirm?: string; form?: string }>({});
  const [linkProblem, setLinkProblem] = useState<string | null>(token ? null : "This reset link is incomplete. Please ask for a new one.");

  useEffect(() => {
    if (location.hash) navigate({ pathname: location.pathname, search: location.search }, { replace: true, state: location.state });
  }, [location, navigate]);

  const reset = useMutation({
    mutationFn: () => unwrap(api.POST("/api/v1/auth/reset-password", { body: { token: token ?? "", password, keepSignedIn: false } })),
    onSuccess: finish,
    onError: (err) => {
      if (!(err instanceof ApiError)) return setErrors({ form: "Something went wrong. Please try again." });
      if (err.code === "INVALID_LINK" || (err.code === "VALIDATION_ERROR" && err.field("token"))) {
        return setLinkProblem("This reset link has expired or was already used. Reset links work once, for 30 minutes.");
      }
      if (err.code === "VALIDATION_ERROR" && err.field("password")) return setErrors({ password: err.field("password") });
      setErrors({ form: err.message });
    }
  });

  if (linkProblem) {
    return (
      <>
        <AuthHead icon="lock" title="Create a new password">
          Use at least 8 characters. Avoid passwords you use on other sites.
        </AuthHead>
        <FormError title="This link doesn't work">{linkProblem}</FormError>
        <ButtonLink to="/forgot-password" variant="primary" size="l" fullWidth>
          Get a new reset link
        </ButtonLink>
      </>
    );
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const found = {
      password: password.length >= 8 ? undefined : "Use at least 8 characters",
      confirm: confirm === password ? undefined : "The two passwords don't match"
    };
    setErrors(found);
    if (!found.password && !found.confirm) reset.mutate();
  };

  const passwordId = `${id}-password`;
  return (
    <form onSubmit={submit} noValidate className="contents">
      <AuthHead icon="lock" title="Create a new password">
        Use at least 8 characters. Avoid passwords you use on other sites.
      </AuthHead>
      {errors.form && <FormError>{errors.form}</FormError>}
      <PasswordField
        id={passwordId}
        label="New password"
        autoComplete="new-password"
        value={password}
        onChange={(e) => {
          setPassword(e.target.value);
          setErrors((x) => ({ ...x, password: undefined }));
        }}
        error={errors.password}
        aria-describedby={`${passwordId}-note ${id}-strength`}
        autoFocus
      />
      <PasswordStrength id={`${id}-strength`} strength={passwordStrength(password)} />
      <PasswordField
        label="Confirm new password"
        autoComplete="new-password"
        value={confirm}
        onChange={(e) => {
          setConfirm(e.target.value);
          setErrors((x) => ({ ...x, confirm: undefined }));
        }}
        error={errors.confirm}
        helper={confirm && confirm === password ? "Passwords match" : undefined}
      />
      <Alert title="You'll be signed out everywhere else">
        Changing your password signs you out of all other devices, so anyone who knew the old one loses access.
      </Alert>
      <Button type="submit" variant="primary" size="l" fullWidth busy={reset.isPending}>
        Update password
      </Button>
    </form>
  );
}
