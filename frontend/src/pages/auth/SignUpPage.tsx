import { useMutation } from "@tanstack/react-query";
import { useId, useState, type FormEvent } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router";
import { ApiError, api, unwrap } from "@/api/client";
import { passwordStrength, rememberVerifyEmail, safeNext, withNext } from "@/auth/authUtils";
import { useMe } from "@/auth/session";
import { Icon } from "@/components/icons/Icon";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { FormField } from "@/components/ui/FormField";
import { PasswordField } from "@/components/ui/PasswordField";
import { PasswordStrength } from "@/components/ui/PasswordStrength";
import { cn } from "@/lib/cn";
import { AuthHead, FormError, GoogleSignIn, LinkRow, TextLink } from "./parts";

type Errors = { name?: string; email?: string; password?: string; agree?: string; form?: string };

/** One password rule (Figma "PasswordRules"): met = green check, not met = grey x, checked on the server = shield. */
function Rule({ met, children }: { met: boolean | null; children: string }) {
  return (
    <li className={cn("flex items-center gap-2 type-body-xs", met ? "text-text-success" : "text-text-secondary")}>
      <Icon name={met === null ? "shield-check" : met ? "circle-check" : "circle-x"} size={16} className={met ? "text-icon-success" : "text-icon-secondary"} />
      <span>
        {children}
        {met !== null && <span className="sr-only">{met ? " (done)" : " (not yet)"}</span>}
      </span>
    </li>
  );
}

/**
 * /sign-up (Figma "Create Account", F2a version): name, email, password with the strength meter, the terms. The API
 * answers the same whether or not the email has an account (nobody can test who shops here), so the next page is
 * always "Check your email".
 */
export default function SignUpPage() {
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"));
  const me = useMe();
  const navigate = useNavigate();
  const id = useId();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [agree, setAgree] = useState(false);
  const [errors, setErrors] = useState<Errors>({});

  const register = useMutation({
    mutationFn: () => unwrap(api.POST("/api/v1/auth/register", { body: { name: name.trim(), email: email.trim(), password } })),
    onSuccess: (sent) => {
      rememberVerifyEmail(sent.email);
      navigate(withNext("/verify-email", next), { state: { email: sent.email } });
    },
    onError: (err) => {
      if (err instanceof ApiError && err.code === "VALIDATION_ERROR" && err.fields.length) {
        return setErrors({ name: err.field("name"), email: err.field("email"), password: err.field("password") });
      }
      setErrors({ form: err instanceof ApiError ? err.message : "Something went wrong. Please try again." });
    }
  });

  if (me.data) return <Navigate to={next} replace />;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const found: Errors = {
      name: name.trim() ? undefined : "Enter your name",
      email: email.trim() ? undefined : "Enter your email address",
      password: password.length >= 8 ? undefined : "Use at least 8 characters",
      agree: agree ? undefined : "Please agree to the Terms and Privacy Policy to continue"
    };
    setErrors(found);
    if (!Object.values(found).some(Boolean)) register.mutate();
  };

  const passwordId = `${id}-password`;
  const agreeErrorId = `${id}-agree-error`;
  return (
    <form onSubmit={submit} noValidate className="contents">
      <AuthHead title="Create your account">Join 2M+ shoppers — it takes less than a minute.</AuthHead>
      <GoogleSignIn label="Sign up with Google" divider="or sign up with email" next={next} />
      {errors.form && <FormError>{errors.form}</FormError>}
      <FormField
        label="Full name"
        leadingIcon="user"
        autoComplete="name"
        value={name}
        onChange={(e) => {
          setName(e.target.value);
          setErrors((x) => ({ ...x, name: undefined }));
        }}
        error={errors.name}
      />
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
        helper="We'll send a 6-digit code to confirm it's you."
      />
      <PasswordField
        id={passwordId}
        label="Password"
        autoComplete="new-password"
        value={password}
        onChange={(e) => {
          setPassword(e.target.value);
          setErrors((x) => ({ ...x, password: undefined }));
        }}
        error={errors.password}
        aria-describedby={`${passwordId}-note ${id}-strength ${id}-rules`}
      />
      <PasswordStrength id={`${id}-strength`} strength={passwordStrength(password)} />
      <ul id={`${id}-rules`} className="flex flex-col gap-1.5" aria-label="Password rules">
        <Rule met={password.length >= 8}>At least 8 characters</Rule>
        <Rule met={null}>Not a known leaked password · checked when you continue</Rule>
      </ul>
      <div className="flex flex-col gap-1.5">
        <Checkbox
          checked={agree}
          onChange={(e) => {
            setAgree(e.target.checked);
            setErrors((x) => ({ ...x, agree: undefined }));
          }}
          aria-invalid={errors.agree ? true : undefined}
          aria-describedby={errors.agree ? agreeErrorId : undefined}
          label={
            <>
              I agree to the{" "}
              <a href="/info/terms" target="_blank" className="underline underline-offset-2">
                Terms
              </a>{" "}
              and{" "}
              <a href="/info/privacy" target="_blank" className="underline underline-offset-2">
                Privacy Policy
              </a>
            </>
          }
        />
        {errors.agree && (
          <p id={agreeErrorId} className="flex items-center gap-1.5 type-body-xs text-text-danger">
            <Icon name="circle-x" size={14} />
            {errors.agree}
          </p>
        )}
      </div>
      <Button type="submit" variant="primary" size="l" fullWidth busy={register.isPending}>
        Create account
      </Button>
      <LinkRow text="Already have an account?">
        <TextLink to={withNext("/sign-in", next)}>Sign in</TextLink>
      </LinkRow>
    </form>
  );
}
