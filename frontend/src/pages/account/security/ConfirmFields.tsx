import { formatCountdown } from "@/auth/authUtils";
import { OtpInput } from "@/components/ui/OtpInput";
import { PasswordField } from "@/components/ui/PasswordField";
import { useCountdown } from "@/lib/useCountdown";
import { linkClass } from "@/pages/auth/linkStyle";
import type { ConfirmFieldsProps } from "./useConfirmItsYou";

/** "Didn't get it?  Resend in 0:42" under an emailed code (one email a minute, like the API allows). */
export function ResendRow({ resendAt, onResend }: { resendAt: number | null; onResend: () => void }) {
  const wait = useCountdown(resendAt);
  return (
    <p className="flex items-center gap-1.5">
      <span className="type-body-s text-text-secondary">Didn't get it?</span>
      {wait > 0 ? (
        <span className="type-label-s text-text-ai">Resend in {formatCountdown(wait)}</span>
      ) : (
        <button type="button" className={linkClass} onClick={onResend}>
          Resend code
        </button>
      )}
    </p>
  );
}

/** The proof inside "Confirm it's you": a password, or six boxes for the app's or the emailed code. */
export function ConfirmFields({ method, value, error, resendAt, onChange, onResend }: ConfirmFieldsProps) {
  if (method === "password") {
    return <PasswordField label="Password" autoComplete="current-password" value={value} onChange={(e) => onChange(e.target.value)} error={error} autoFocus />;
  }
  return (
    <>
      <OtpInput label={method === "app" ? "6-digit code from your authenticator app" : "6-digit code from the email"} value={value} onChange={onChange} error={error} autoFocus />
      {method === "email" && <ResendRow resendAt={resendAt} onResend={onResend} />}
    </>
  );
}
