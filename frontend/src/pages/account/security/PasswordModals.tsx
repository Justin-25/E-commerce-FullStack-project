import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useState, type FormEvent } from "react";
import { ApiError, api, unwrap } from "@/api/client";
import { maskEmail, passwordStrength } from "@/auth/authUtils";
import { meKey } from "@/auth/session";
import { Alert } from "@/components/ui/Alert";
import { Modal } from "@/components/ui/Modal";
import { PasswordField } from "@/components/ui/PasswordField";
import { PasswordStrength } from "@/components/ui/PasswordStrength";
import { FormError, TextLink } from "@/pages/auth/parts";
import { attemptsNote, problem, securityKey } from "./securityApi";

type Errors = { current?: string; next?: string; again?: string; form?: string };
type Props = { open: boolean; onOpenChange: (open: boolean) => void; email: string };

/** Figma "Change Password" → "Password Changed". The page gives it a new `key` each time it opens, so it starts empty. */
export function ChangePasswordModal({ open, onOpenChange, email }: Props) {
  const client = useQueryClient();
  const id = useId();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const clear = (field: keyof Errors) => setErrors((x) => ({ ...x, [field]: undefined }));

  const change = useMutation({
    mutationFn: () => unwrap(api.POST("/api/v1/auth/change-password", { body: { currentPassword: current, newPassword: next } })),
    onSuccess: ({ user }) => {
      client.setQueryData(meKey, user);
      void client.invalidateQueries({ queryKey: securityKey });
    },
    onError: (err) => {
      if (!(err instanceof ApiError)) return setErrors({ form: problem(err) });
      const wrong = err.field("currentPassword");
      const refused = err.field("newPassword");
      if (wrong || refused) return setErrors({ current: wrong && wrong + attemptsNote(err), next: refused });
      setErrors({ form: err.message }); // paused after 5 wrong ones, can't reach the server…
    }
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const found: Errors = {
      current: current ? undefined : "Enter your current password",
      next: next.length >= 8 ? undefined : "Use at least 8 characters",
      again: again === next ? undefined : "The two passwords don't match"
    };
    setErrors(found);
    if (!found.current && !found.next && !found.again) change.mutate();
  };

  if (change.isSuccess) {
    return <Modal open={open} onOpenChange={onOpenChange} tone="success" title="Password changed" description="You're still signed in here. Every other device was signed out." />;
  }
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      icon="key"
      title="Change your password"
      description="Use at least 8 characters. Avoid passwords you use on other sites."
      confirmLabel="Change password"
      formId={`${id}-form`}
      busy={change.isPending}
    >
      <form id={`${id}-form`} onSubmit={submit} noValidate className="flex flex-col gap-4">
        {errors.form && <FormError>{errors.form}</FormError>}
        <PasswordField
          label="Current password"
          autoComplete="current-password"
          value={current}
          onChange={(e) => {
            setCurrent(e.target.value);
            clear("current");
          }}
          error={errors.current}
          autoFocus
          action={
            <TextLink to="/forgot-password" state={{ email }}>
              Forgot password?
            </TextLink>
          }
        />
        <PasswordField
          id={`${id}-next`}
          label="New password"
          autoComplete="new-password"
          value={next}
          onChange={(e) => {
            setNext(e.target.value);
            clear("next");
          }}
          error={errors.next}
          aria-describedby={`${id}-next-note ${id}-strength`}
        />
        <PasswordStrength id={`${id}-strength`} strength={passwordStrength(next)} />
        <PasswordField
          label="Confirm new password"
          autoComplete="new-password"
          value={again}
          onChange={(e) => {
            setAgain(e.target.value);
            clear("again");
          }}
          error={errors.again}
          helper={again && again === next ? "Passwords match" : undefined}
        />
        <Alert title="Other devices will be signed out">Changing your password signs you out everywhere else, so anyone who knew the old one loses access.</Alert>
      </form>
    </Modal>
  );
}

/** The answer to "Create a password" (Google-only accounts): the reset email, which the API sends to them too. */
export function CreatePasswordModal({ open, onOpenChange, email, error }: Props & { error: unknown }) {
  if (error) return <Modal open={open} onOpenChange={onOpenChange} tone="danger" title="We couldn't send the link" description={problem(error)} />;
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      icon="mail"
      title="Check your inbox"
      description={`We sent a link to ${maskEmail(email)}. Open it within 30 minutes to create your password; after that you can sign in with either.`}
    />
  );
}
