import type { ReactNode } from "react";
import { useLocation } from "react-router";
import { ApiError } from "@/api/client";
import { safeNext } from "@/auth/authUtils";
import { ROLE_NAME, type AdminRole } from "@/auth/adminRoles";
import { Icon, type IconName } from "@/components/icons/Icon";
import { ButtonLink } from "@/components/ui/Button";
import { LoadError } from "@/pages/account/security/parts";

/**
 * Why the API refused an admin page (403 with `details.reason`, backend admin/access.ts), when trying again won't help:
 * two-step verification is off (an account made an admin while signed in never went through sign-in's set-up), the
 * account isn't an admin any more, or the page needs a role this admin doesn't have.
 */
type Refusal = { kind: "two_factor" } | { kind: "not_admin" } | { kind: "role"; role: AdminRole };
function refusalOf(err: unknown): Refusal | null {
  if (!(err instanceof ApiError) || err.status !== 403) return null;
  const { reason, role } = err.details;
  if (reason === "two_factor_required") return { kind: "two_factor" };
  if (reason === "not_an_admin") return { kind: "not_admin" };
  if (reason === "missing_role" && typeof role === "string" && role in ROLE_NAME) return { kind: "role", role: role as AdminRole };
  return null;
}

/**
 * An admin page that didn't load. A refusal says why and what to do, since Try again won't help; anything else is the
 * usual "couldn't load" with Try again.
 */
export function AdminLoadError({ error, what, onRetry }: { error: unknown; what: string; onRetry: () => void }) {
  const { pathname, search } = useLocation();
  const refusal = refusalOf(error);
  if (!refusal) return <LoadError what={what} onRetry={onRetry} />;
  if (refusal.kind === "two_factor")
    return (
      <Refused
        icon="shield-check"
        title="Turn on two-step verification first"
        action={
          // Back to this page afterwards (the set-up page only follows a path on this site).
          <ButtonLink to={`/account/security/two-step?next=${encodeURIComponent(safeNext(pathname + search, "/admin"))}`} variant="primary">
            Set up two-step verification
          </ButtonLink>
        }
      >
        Admin pages open only with a code from your authenticator app as well as your password, so nobody else can use this account. It takes about 2 minutes, and you&apos;ll come back here.
      </Refused>
    );
  if (refusal.kind === "not_admin")
    return (
      <Refused
        icon="lock"
        title="This page is for Vendora admins"
        action={
          <ButtonLink to="/" variant="outline">
            Back to shopping
          </ButtonLink>
        }
      >
        This account isn&apos;t an admin any more. If that&apos;s a mistake, ask whoever manages admin accounts.
      </Refused>
    );
  return (
    <Refused
      icon="lock"
      title={`This page needs the ${ROLE_NAME[refusal.role]} role`}
      action={
        <ButtonLink to="/admin" variant="outline">
          Back to the dashboard
        </ButtonLink>
      }
    >
      Each Vendora admin has only the roles they need. If this is part of your work, ask whoever manages admin accounts to add it.
    </Refused>
  );
}

function Refused({ icon, title, children, action }: { icon: IconName; title: string; children: ReactNode; action: ReactNode }) {
  return (
    <section aria-labelledby="admin-refused" className="flex flex-col items-center gap-3 rounded-xl border border-border-default bg-bg-page px-6 py-12 text-center">
      <span aria-hidden className="flex size-14 items-center justify-center rounded-full bg-bg-muted text-icon-primary">
        <Icon name={icon} size={26} />
      </span>
      <h2 id="admin-refused" className="type-heading-h4 text-text-primary">
        {title}
      </h2>
      <p className="max-w-md type-body-s text-text-secondary">{children}</p>
      {action}
    </section>
  );
}
