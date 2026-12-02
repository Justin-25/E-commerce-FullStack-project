import { useMutation } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { ApiError, api, unwrap } from "@/api/client";
import { withNext } from "@/auth/authUtils";
import { useFinishSignIn } from "@/auth/signIn";
import { Button } from "@/components/ui/Button";
import { PasswordField } from "@/components/ui/PasswordField";
import { AuthHead, FormError, LinkRow, TextLink } from "./parts";

/**
 * Figma "Connect Google": Google's email already has a Vendora account with a password. Entering that password once
 * connects Google (with two-step on, the code screen comes next). The page can't show which email it is: the pending
 * sign-in lives in an httpOnly cookie.
 */
export function ConnectGoogleForm({ next }: { next: string }) {
  const finish = useFinishSignIn(next);
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string>();
  const [formError, setFormError] = useState<string>();

  const link = useMutation({
    mutationFn: () => unwrap(api.POST("/api/v1/auth/google/link", { body: { password } })),
    onSuccess: finish,
    onError: (err) => {
      if (!(err instanceof ApiError)) return setFormError("Something went wrong. Please try again.");
      if (err.code === "CHALLENGE_EXPIRED") return navigate(withNext("/sign-in", next), { replace: true, state: { notice: "expired" } });
      if (err.code === "INVALID_CREDENTIALS") {
        const left = Number(err.details.attemptsLeft);
        return setError(`That password isn't right.${left >= 1 ? ` ${left} ${left === 1 ? "attempt" : "attempts"} left before a 15-minute pause.` : ""}`);
      }
      setFormError(err.message); // paused, Google connected elsewhere meanwhile, can't reach the server…
    }
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(undefined);
    if (!password) return setError("Enter your Vendora password");
    setError(undefined);
    link.mutate();
  };

  return (
    <form onSubmit={submit} noValidate className="contents">
      <AuthHead icon="globe" title="Connect Google to your account">
        There's already a Vendora account with your Google email. Enter that account's password once to connect them; after that, Continue with
        Google signs you straight in.
      </AuthHead>
      {formError && <FormError>{formError}</FormError>}
      <PasswordField
        label="Password"
        autoComplete="current-password"
        value={password}
        onChange={(e) => {
          setPassword(e.target.value);
          setError(undefined);
        }}
        error={error}
        autoFocus
        action={<TextLink to="/forgot-password">Forgot password?</TextLink>}
      />
      <Button type="submit" variant="primary" size="l" fullWidth busy={link.isPending}>
        Connect and sign in
      </Button>
      <LinkRow text="Not what you wanted?">
        <TextLink to={withNext("/sign-in", next)}>Back to sign in</TextLink>
      </LinkRow>
    </form>
  );
}
