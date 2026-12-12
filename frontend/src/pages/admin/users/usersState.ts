import type { components } from "@/api/schema";
import type { IconName } from "@/components/icons/Icon";
import type { BadgeVariant } from "@/components/ui/Badge";
import { rolesText } from "@/auth/adminRoles";
import { formatDay, formatDayTime, formatTime, formatWhen } from "@/lib/time";
import { ACTIVITY } from "@/pages/account/security/securityApi";
import type { AttentionTone } from "@/pages/seller/parts/AttentionRow";
import { entryDetail } from "../audit/auditState";
import { listHref, type ListView } from "../parts/listView";

// Admin → Users (/admin/users, Support): what the list and one account's page show for each answer of the API, and the
// addresses they live at. Pure helpers, unit-tested in usersState.test.ts.

export type UserList = components["schemas"]["AdminUserList"];
export type UserRow = UserList["items"][number];
export type AdminUser = components["schemas"]["AdminUser"];

export const USER_TABS = ["all", "customers", "sellers", "admins", "locked_suspended"] as const;
export type UserTab = (typeof USER_TABS)[number];
export type UsersView = ListView<UserTab>;
export const USER_TAB_LABEL: Record<UserTab, string> = { all: "All", customers: "Customers", sellers: "Sellers", admins: "Admins", locked_suspended: "Locked or suspended" };

export const USERS_PATH = "/admin/users";
export const usersHref = (view: UsersView): string => listHref(USERS_PATH, view, "all");
export const userHref = (id: string): string => `${USERS_PATH}/${id}`;

export const userCount = (tab: UserTab, c: UserList["counts"] | undefined): number | undefined =>
  c && { all: c.all, customers: c.customers, sellers: c.sellers, admins: c.admins, locked_suspended: c.lockedSuspended }[tab];

type Label = { label: string; variant: BadgeVariant };

/** Figma: Customer grey, Seller orange, Admin violet. */
export function roleBadge(role: UserRow["role"]): Label {
  switch (role) {
    case "CUSTOMER":
      return { label: "Customer", variant: "neutral" };
    case "SELLER":
      return { label: "Seller", variant: "bestseller" };
    case "ADMIN":
      return { label: "Admin", variant: "ai" };
  }
}

export const twoStepBadge = (on: boolean): Label => (on ? { label: "On", variant: "success" } : { label: "Off", variant: "neutral" });

/** The minutes left of a lock ("12"); null when it's over (the page can be older than the lock). */
export function lockMinutes(lockedUntil: string | null, now = Date.now()): number | null {
  if (!lockedUntil) return null;
  const left = Math.ceil((new Date(lockedUntil).getTime() - now) / 60_000);
  return left > 0 ? left : null;
}

/** Figma: Active, "Locked · 12 min", Suspended. */
export function userStatus(u: Pick<UserRow, "status" | "lockedUntil">, now = Date.now()): Label {
  if (u.status === "SUSPENDED") return { label: "Suspended", variant: "deal" };
  const minutes = lockMinutes(u.lockedUntil, now);
  return minutes ? { label: `Locked · ${minutes} min`, variant: "deal" } : { label: "Active", variant: "success" };
}

export function usersEmptyText(view: UsersView): { title: string; message: string } {
  if (view.q) return { title: `No accounts match “${view.q}”`, message: `Searched names and email addresses${view.tab === "all" ? "" : ` in ${USER_TAB_LABEL[view.tab]}`}. A store's own name is searched on Stores.` };
  if (view.tab === "locked_suspended") return { title: "No one is locked or suspended", message: "Accounts locked after wrong passwords (15 minutes) and suspended accounts show here." };
  return { title: view.tab === "sellers" ? "No sellers yet" : "No accounts here yet", message: "New accounts show here as people sign up." };
}

// --- one account ---

/** Figma "carlo.reyes@example.com · verified · joined Jan 2023 · last sign-in today, 9:12 AM" (the email on its own). */
export function accountLine(u: Pick<AdminUser, "emailVerified" | "lastSignInAt">, joined: string, now = new Date()): string {
  const last = u.lastSignInAt ? `last sign-in ${formatWhen(u.lastSignInAt, now).replace(/^(Today|Yesterday)/, (d) => d.toLowerCase())}` : "never signed in";
  return [u.emailVerified ? "email verified" : "email not verified", `joined ${joined}`, last].join(" · ");
}

type TextFact = { label: string; value: string };
/** Figma's two columns (the store, a link, is the page's own). */
export function userFacts(u: AdminUser, now = Date.now()): { security: TextFact[]; activity: TextFact[] } {
  const left = u.twoFactor.backupCodesLeft;
  return {
    security: [
      { label: "Two-step verification", value: u.twoFactor.enabled ? `On · ${left === 1 ? "1 backup code" : `${left} backup codes`} left` : "Off" },
      { label: "Google sign-in", value: u.google ? "Connected" : "Not connected" },
      { label: "Signed in on", value: u.openSessions === 0 ? "No devices" : u.openSessions === 1 ? "1 device" : `${u.openSessions} devices` }
    ],
    activity: [
      { label: "Orders placed", value: new Intl.NumberFormat("en-US").format(u.orders) },
      { label: "Sign-in", value: u.lockedUntil && lockMinutes(u.lockedUntil, now) ? `Locked until ${formatTime(u.lockedUntil)}` : "Not locked" },
      ...(u.role === "ADMIN" ? [{ label: "Admin roles", value: u.adminRoles.length ? rolesText(u.adminRoles) : "None" }] : [])
    ]
  };
}

type Store = NonNullable<AdminUser["store"]>;
/** The store beside its owner: where Support looks at it, if it has a page yet. */
export function storeLink(s: Store): { text: string; to: string | null } {
  switch (s.status) {
    case "APPROVED":
      return { text: "Live", to: `/admin/stores/${s.id}` };
    case "SUSPENDED":
      return { text: s.suspendedWithAccount ? "Down with the account" : "Suspended", to: `/admin/stores/${s.id}` };
    case "PENDING":
      return { text: "Waiting for approval", to: `/admin/approvals/${s.id}` };
    case "CHANGES_REQUESTED":
      return { text: "Changes requested", to: `/admin/approvals/${s.id}` };
    case "REJECTED":
      return { text: "Rejected", to: `/admin/approvals/${s.id}` };
    case "DRAFT":
      return { text: "Not submitted yet", to: null };
  }
}

/** "Suspended by Sam Support on Nov 17" (who and when, as far as it's known). */
export const suspendedTitle = (s: NonNullable<AdminUser["suspended"]>, now = new Date()): string => `Suspended${s.by ? ` by ${s.by}` : ""}${s.at ? ` on ${formatDay(s.at, now)}` : ""}`;

/** The open link of a two-step reset: who sent it, and until when it works. */
export const resetText = (r: NonNullable<AdminUser["twoFactorReset"]>, now = new Date()): string =>
  `${r.by ?? "Support"} sent the link on ${formatDayTime(r.requestedAt, now)}. It works until ${formatDayTime(r.expiresAt, now)}, and nothing changes until they open it.`;

type Look = { icon: IconName; tone: AttentionTone; title: string };
const TONE: Record<"success" | "warning", AttentionTone> = { success: "ok", warning: "warn" };

/**
 * One line of the account's security activity: the words the owner reads on their own page, except what's about "you"
 * or only Support sees (each wrong password or code). One the API adds later still shows, by its own name.
 */
export function activityLook(type: string): Look {
  if (type === "LOGIN_FAILED") return { icon: "alert-triangle", tone: "warn", title: "Wrong password or code" };
  if (type === "LOCKED") return { icon: "alert-triangle", tone: "warn", title: "Sign-in paused after wrong passwords" };
  const own = type in ACTIVITY ? ACTIVITY[type as keyof typeof ACTIVITY] : undefined;
  if (own) return { icon: own.icon, tone: own.tone ? TONE[own.tone] : "info", title: own.title };
  const words = type.toLowerCase().replaceAll("_", " ");
  return { icon: "info", tone: "info", title: words.charAt(0).toUpperCase() + words.slice(1) };
}

/** Figma "Chrome on Windows · Quezon City · today, 9:12 AM"; the IP address when the place isn't known. */
export const activityDetail = (e: AdminUser["securityActivity"][number], now = new Date()): string => [e.device, e.location ?? e.ip, formatWhen(e.at, now)].filter(Boolean).join(" · ");

/** One line of the admin history (the audit log about this account), in words, with the reason that went with it. */
export function userHistoryLook(h: AdminUser["history"][number]): { icon: IconName; title: string; note: string | null } {
  const note = entryDetail(h);
  switch (h.action) {
    case "user.suspend":
      return { icon: "alert-triangle", title: "Suspended the account", note };
    case "user.reactivate":
      return { icon: "circle-check", title: "Reactivated the account", note };
    case "user.two_factor_reset_requested":
      return { icon: "send", title: "Sent a two-step reset link", note };
    case "user.two_factor_reset":
      return { icon: "shield-check", title: "Two-step verification was reset (they confirmed it)", note: null };
    case "admin.create":
      return { icon: "key", title: "Made an admin", note };
    case "admin.change_roles":
      return { icon: "key", title: "Admin roles changed", note };
    case "admin.remove":
      return { icon: "key", title: "Removed as an admin", note };
    default: {
      const words = h.action.replace(/^\w+\./, "").replaceAll("_", " ");
      return { icon: "info", title: words.charAt(0).toUpperCase() + words.slice(1), note };
    }
  }
}

// --- the words of the decisions ---

const SHIPPING = "paid orders they can't ship are cancelled and refunded after the ship-by deadline";

/** Figma's "Suspend account?" text; the store only when there's a live one to take down. */
export const suspendText = (u: Pick<AdminUser, "store">): string =>
  `They're signed out everywhere at once and can't sign in.${u.store?.status === "APPROVED" ? ` Their store ${u.store.name} is hidden from shoppers; ${SHIPPING}.` : ""}`;

export function reactivateText(u: Pick<AdminUser, "store">): string {
  const s = u.store;
  const store = !s || s.status !== "SUSPENDED" ? "" : s.suspendedWithAccount ? ` Their store ${s.name} is open to shoppers again too.` : ` Their store ${s.name} was suspended on its own, so it stays suspended.`;
  return `They can sign in again, and get an email about it.${store}`;
}
