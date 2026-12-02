import { useMutation } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { ApiError, api, unwrap } from "@/api/client";
import { withNext } from "@/auth/authUtils";
import { useFinishSignIn } from "@/auth/signIn";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { FormField } from "@/components/ui/FormField";
import { OtpInput } from "@/components/ui/OtpInput";
import { CONTACT_EMAIL } from "@/pages/legal/legalInfo";
import { linkClass } from "./linkStyle";
import { AuthHead, FormError, LinkRow } from "./parts";

const attemptsLeft = (err: ApiError) => {
  const left = Number(err.details.attemptsLeft);
  return left >= 1 ? ` ${left} ${left === 1 ? "try" : "tries"} left.` : "";
};

/**
 * Figma "Two-Step Verification" and "Two-Step · Backup Code": after a right password (or Google) for an account with
 * two-step on. The pending sign-in lives in an httpOnly cookie for a few minutes; this page only sends the code.
 */
export function TwoStepForm({ next }: { next: string }) {
  const finish = useFinishSignIn(next);
  const navigate = useNavigate();
  const [mode, setMode] = useState<"app" | "backup">("app");
  const [code, setCode] = useState("");
  const [backupCode, setBackupCode] = useState("");
  const [trustDevice, setTrustDevice] = useState(false);
  const [error, setError] = useState<string>();
  const [formError, setFormError] = useState<string>();

  const verify = useMutation({
    mutationFn: () =>
      unwrap(api.POST("/api/v1/auth/2fa/verify", { body: mode === "app" ? { code, trustDevice } : { backupCode: backupCode.trim(), trustDevice } })),
    onSuccess: finish,
    onError: (err) => {
      if (!(err instanceof ApiError)) return setFormError("Something went wrong. Please try again.");
      if (err.code === "CHALLENGE_EXPIRED") return navigate(withNext("/sign-in", next), { replace: true, state: { notice: "expired" } });
      if (err.code === "INVALID_CODE") {
        return setError(mode === "app" ? `That code isn't right.${attemptsLeft(err)}` : `That backup code isn't right or was already used.${attemptsLeft(err)}`);
      }
      if (err.code === "VALIDATION_ERROR" && err.fields.length) return setError(err.field("code") ?? err.field("backupCode") ?? err.message);
      setFormError(err.message); // paused after too many wrong codes, can't reach the server…
    }
  });

  const switchTo = (to: "app" | "backup") => {
    setMode(to);
    setError(undefined);
    setFormError(undefined);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(undefined);
    if (mode === "app" && code.length !== 6) return setError("Enter the 6-digit code from your authenticator app");
    if (mode === "backup" && !backupCode.trim()) return setError("Enter one of your backup codes");
    setError(undefined);
    verify.mutate();
  };

  const support = (
    <a href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent("Two-step verification: lost my phone")}`} className={linkClass}>
      Contact support
    </a>
  );

  return (
    <form onSubmit={submit} noValidate className="contents">
      {mode === "app" ? (
        <>
          <AuthHead icon="smartphone" title="Two-step verification">
            Open your authenticator app and enter the 6-digit code for Vendora.
          </AuthHead>
          {formError && <FormError>{formError}</FormError>}
          <OtpInput
            label="6-digit code from your authenticator app"
            value={code}
            onChange={(v) => {
              setCode(v);
              setError(undefined);
            }}
            error={error}
            autoFocus
          />
        </>
      ) : (
        <>
          <AuthHead icon="key" title="Use a backup code">
            Enter one of the backup codes you saved when you turned on two-step verification. Each code works once.
          </AuthHead>
          {formError && <FormError>{formError}</FormError>}
          <FormField
            label="Backup code"
            leadingIcon="key"
            placeholder="kq7mz-4hx2p"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            value={backupCode}
            onChange={(e) => {
              setBackupCode(e.target.value);
              setError(undefined);
            }}
            error={error}
            autoFocus
          />
        </>
      )}
      <Checkbox label="Trust this device for 30 days" checked={trustDevice} onChange={(e) => setTrustDevice(e.target.checked)} />
      <Button type="submit" variant="primary" size="l" fullWidth busy={verify.isPending}>
        Verify and sign in
      </Button>
      <LinkRow>
        <button type="button" className={linkClass} onClick={() => switchTo(mode === "app" ? "backup" : "app")}>
          {mode === "app" ? "Use a backup code instead" : "Use your authenticator app instead"}
        </button>
      </LinkRow>
      <LinkRow text={mode === "app" ? "Lost your phone?" : "Lost your phone and codes?"}>{support}</LinkRow>
    </form>
  );
}
