import type { ReactNode } from "react";
import { Navigate, Outlet, useLocation } from "react-router";
import { useMe, type User } from "./session";

/**
 * Page-level guards. They only decide what to SHOW: the API checks every request itself (role, store, admin roles),
 * so a guard is about a good experience (send signed-out people to sign in, then back), never about security.
 */
function Gate({ allow, children }: { allow: (u: User) => boolean; children?: ReactNode }) {
  const me = useMe();
  const location = useLocation();
  if (me.isPending) return <div className="min-h-[60vh]" aria-busy="true" aria-label="Loading" />;
  if (!me.data) return <Navigate to={`/sign-in?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  if (!allow(me.data)) return <Navigate to="/" replace />;
  return children ?? <Outlet />;
}

export const RequireAuth = ({ children }: { children?: ReactNode }) => <Gate allow={() => true}>{children}</Gate>;
/** Seller Center pages: sellers only (/seller/onboarding uses RequireAuth, so a shopper can start a store there). */
export const RequireSeller = ({ children }: { children?: ReactNode }) => <Gate allow={(u) => u.role === "SELLER"}>{children}</Gate>;
export const RequireAdmin = ({ children }: { children?: ReactNode }) => <Gate allow={(u) => u.role === "ADMIN"}>{children}</Gate>;
