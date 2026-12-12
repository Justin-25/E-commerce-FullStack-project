import type { User } from "./session";

/** What an admin may do (backend admin/access.ts): each admin holds only the roles they need. */
export type AdminRole = NonNullable<User["adminRoles"]>[number];

export const ROLE_NAME: Record<AdminRole, string> = { SUPPORT: "Support", FINANCE: "Finance", MODERATION: "Moderation" };

/** Figma's sidebar: "Support · Finance", always in the same order; "Admin" for an admin without any role. */
export function rolesText(roles: readonly AdminRole[] | undefined): string {
  const names = (Object.keys(ROLE_NAME) as AdminRole[]).filter((r) => roles?.includes(r)).map((r) => ROLE_NAME[r]);
  return names.join(" · ") || "Admin";
}

/**
 * Whether to show something that needs a role. Only for show: the API checks the role on every request. Unknown roles
 * (an API from before it sent them) count as "maybe", so nothing disappears during a deploy.
 */
export const mayUse = (roles: readonly AdminRole[] | undefined, role: AdminRole | undefined): boolean => !role || !roles || roles.includes(role);
