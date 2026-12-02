import type { ReactNode } from "react";
import { Link } from "react-router";
import { rememberNext } from "@/auth/authUtils";
import { useGoogleEnabled } from "@/auth/signIn";
import { Icon, type IconName } from "@/components/icons/Icon";
import { Alert } from "@/components/ui/Alert";
import { buttonClass } from "@/components/ui/buttonStyles";
import { DividerLabel } from "@/components/ui/DividerLabel";
import { cn } from "@/lib/cn";
import { linkClass } from "./linkStyle";

/** Figma sign-in screens: an optional 64 px icon circle (56 on phones), the title (H1, H2 on phones) and a Body/M line. */
export function AuthHead({ icon, title, children }: { icon?: IconName; title: string; children: ReactNode }) {
  return (
    <>
      <title>{`${title} · Vendora`}</title>
      {icon && (
        <span className="flex size-14 items-center justify-center rounded-full bg-bg-muted text-icon-primary lg:size-16">
          <Icon name={icon} size={28} />
        </span>
      )}
      <h1 className="type-heading-h2 text-text-primary lg:type-heading-h1">{title}</h1>
      <p className="type-body-m text-text-secondary">{children}</p>
    </>
  );
}

/** Figma "LinkRow": "New to Vendora?  Create an account", centred. */
export function LinkRow({ text, children }: { text?: string; children: ReactNode }) {
  return (
    <p className="flex flex-wrap items-center justify-center gap-1.5 text-center">
      {text && <span className="type-body-s text-text-secondary">{text}</span>}
      {children}
    </p>
  );
}

/** A problem with the whole form (not one field): the connection, a pause, a suspended account. Announced once. */
export function FormError({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <Alert tone="danger" title={title} role="alert">
      {children}
    </Alert>
  );
}

/** Google's "G", in its own colors (Google's sign-in branding rules ask for the real mark; Figma has a placeholder). */
function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden focusable="false">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

/**
 * "Continue with Google" + the "or sign in with email" divider; nothing when the server has Google switched off.
 * It's a plain link: the API starts the Google flow and sends the browser to Google's account chooser. Where to go
 * afterwards is kept in this tab meanwhile (the API brings people back to the home page).
 */
export function GoogleSignIn({ label, divider, next, keepSignedIn = false }: { label: string; divider: string; next: string; keepSignedIn?: boolean }) {
  const enabled = useGoogleEnabled();
  if (!enabled) return null;
  return (
    <>
      <a
        href={`/api/v1/auth/google/start?mode=sign_in&keepSignedIn=${keepSignedIn}`}
        onClick={() => rememberNext(next)}
        className={cn(buttonClass({ variant: "outline", size: "l", fullWidth: true }))}
      >
        <GoogleMark />
        {label}
      </a>
      <DividerLabel>{divider}</DividerLabel>
    </>
  );
}

export function TextLink({ to, children, state }: { to: string; children: ReactNode; state?: unknown }) {
  return (
    <Link to={to} state={state} className={linkClass}>
      {children}
    </Link>
  );
}
