import { Link, Navigate, useOutletContext } from "react-router";
import { useMe } from "@/auth/session";
import type { AccountOutlet } from "@/auth/useSignOut";
import { Icon } from "@/components/icons/Icon";
import { ACCOUNT_NAV } from "@/components/layout/links";
import { Avatar } from "@/components/ui/Avatar";
import { cn } from "@/lib/cn";
import { DESKTOP, useMediaQuery } from "@/lib/useMediaQuery";

const row = "flex h-14 w-full items-center gap-3 px-4 type-label-m text-text-primary hover:bg-bg-subtle focus-visible:-outline-offset-2";
const box = "overflow-hidden rounded-xl border border-border-default bg-bg-page";

/**
 * /account (Figma "Account — Mobile"): on phones and tablets, the account menu as a page, with the only Sign out there.
 * From 1024px the same menu is always beside the page, so /account opens Sign-in & security (Your orders from F4).
 */
export default function AccountPage() {
  const me = useMe().data;
  const { signOut } = useOutletContext<AccountOutlet>();
  const desktop = useMediaQuery(DESKTOP);
  if (desktop) return <Navigate to="/account/security" replace />;
  return (
    <div className="flex flex-col gap-4">
      <title>Account · Vendora</title>
      <h1 className="type-heading-h2 text-text-primary">Account</h1>
      {me && (
        <div className="flex items-center gap-3">
          <Avatar name={me.name} />
          <p className="flex min-w-0 flex-col">
            <span className="truncate type-label-m text-text-primary">{me.name}</span>
            <span className="truncate type-body-xs text-text-secondary">{me.email}</span>
          </p>
        </div>
      )}
      <nav aria-label="Your account" className={cn(box, "divide-y divide-border-default")}>
        {ACCOUNT_NAV.map((l) => (
          <Link key={l.to} to={l.to} className={row}>
            <Icon name={l.icon} size={20} className="text-icon-primary" />
            <span className="flex-1">{l.label}</span>
            <Icon name="chevron-right" size={18} className="text-icon-secondary" />
          </Link>
        ))}
      </nav>
      <div className={box}>
        <button type="button" onClick={() => signOut.mutate()} disabled={signOut.isPending} aria-busy={signOut.isPending || undefined} className={cn(row, "disabled:opacity-50")}>
          <Icon name="log-out" size={20} className="text-icon-primary" />
          Sign out
        </button>
      </div>
    </div>
  );
}
