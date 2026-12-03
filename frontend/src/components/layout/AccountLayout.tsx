import { NavLink, Outlet } from "react-router";
import { useMe } from "@/auth/session";
import { useSignOut, type AccountOutlet } from "@/auth/useSignOut";
import { Icon } from "@/components/icons/Icon";
import { Avatar } from "@/components/ui/Avatar";
import { Modal } from "@/components/ui/Modal";
import { cn } from "@/lib/cn";
import { ACCOUNT_NAV, CONTAINER } from "./links";

/**
 * Figma _account.js: inside the store layout, a 264 px account menu (profile, links, Sign out) beside the page, on a
 * light grey background. Phones and tablets hide the menu: /account shows it as a page there, with Sign out (AccountPage).
 */
export function AccountLayout() {
  const me = useMe().data;
  const signOut = useSignOut();
  const row = "flex items-center gap-3 rounded-md px-3 py-2.5";
  return (
    <div className="bg-bg-subtle">
      <div className={cn(CONTAINER, "flex gap-8 pb-12 pt-4 lg:pb-20 lg:pt-8")}>
        <aside className="hidden w-66 shrink-0 flex-col gap-1 lg:flex">
          {me && (
            <div className="flex items-center gap-3 pb-4">
              <Avatar name={me.name} />
              <p className="flex min-w-0 flex-col">
                <span className="truncate type-label-m text-text-primary">{me.name}</span>
                <span className="truncate type-body-xs text-text-secondary">{me.email}</span>
              </p>
            </div>
          )}
          <nav aria-label="Your account" className="flex flex-col gap-1">
            {ACCOUNT_NAV.map((l) => (
              <NavLink
                key={l.to}
                to={l.to}
                className={({ isActive }) => cn(row, isActive ? "bg-bg-muted type-label-m text-text-primary" : "type-body-s text-text-secondary hover:bg-bg-muted/60")}
              >
                {({ isActive }) => (
                  <>
                    <Icon name={l.icon} size={18} className={isActive ? "text-icon-primary" : "text-icon-secondary"} />
                    {l.label}
                  </>
                )}
              </NavLink>
            ))}
          </nav>
          <hr className="my-2 border-border-default" />
          <button
            type="button"
            onClick={() => signOut.mutate()}
            disabled={signOut.isPending}
            aria-busy={signOut.isPending || undefined}
            className={cn(row, "type-body-s text-text-secondary hover:bg-bg-muted/60 disabled:opacity-50")}
          >
            <Icon name="log-out" size={18} className="text-icon-secondary" />
            Sign out
          </button>
        </aside>
        <div className="flex min-w-0 flex-1 flex-col gap-5">
          <Outlet context={{ signOut } satisfies AccountOutlet} />
        </div>
      </div>
      <Modal
        open={signOut.isError}
        onOpenChange={() => signOut.reset()}
        tone="danger"
        title="You're still signed in"
        description="We couldn't reach Vendora to sign you out. Check your connection and try again."
      />
    </div>
  );
}
