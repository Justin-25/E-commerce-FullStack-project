import { ApiError } from "@/api/client";
import { ROLE_NAME, type AdminRole } from "@/auth/adminRoles";
import { Icon } from "@/components/icons/Icon";
import { ButtonLink } from "@/components/ui/Button";
import { LoadError } from "@/pages/account/security/parts";

/** The role a 403 asks for ("missing_role", backend admin/access.ts), or null when something else went wrong. */
function missingRole(err: unknown): AdminRole | null {
  if (!(err instanceof ApiError) || err.status !== 403 || err.details.reason !== "missing_role") return null;
  const role = err.details.role;
  return typeof role === "string" && role in ROLE_NAME ? (role as AdminRole) : null;
}

/**
 * An admin page that didn't load. Without the role it needs (an address typed by hand, or a role taken away a moment
 * ago) it says which role, since trying again won't help; anything else is the usual "couldn't load" with Try again.
 */
export function AdminLoadError({ error, what, onRetry }: { error: unknown; what: string; onRetry: () => void }) {
  const role = missingRole(error);
  if (!role) return <LoadError what={what} onRetry={onRetry} />;
  return (
    <section aria-labelledby="needs-role" className="flex flex-col items-center gap-3 rounded-xl border border-border-default bg-bg-page px-6 py-12 text-center">
      <span aria-hidden className="flex size-14 items-center justify-center rounded-full bg-bg-muted text-icon-primary">
        <Icon name="lock" size={26} />
      </span>
      <h2 id="needs-role" className="type-heading-h4 text-text-primary">
        This page needs the {ROLE_NAME[role]} role
      </h2>
      <p className="max-w-md type-body-s text-text-secondary">Each Vendora admin has only the roles they need. If this is part of your work, ask whoever manages admin accounts to add it.</p>
      <ButtonLink to="/admin" variant="outline">
        Back to the dashboard
      </ButtonLink>
    </section>
  );
}
