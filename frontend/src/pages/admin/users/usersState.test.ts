import { describe, expect, it } from "vitest";
import { backTo } from "../parts/backTo";
import { parseListView } from "../parts/listView";
import { checkReason } from "../parts/reason";
import {
  accountLine,
  activityDetail,
  activityLook,
  lockMinutes,
  reactivateText,
  resetText,
  storeLink,
  suspendedTitle,
  suspendText,
  USER_TABS,
  userCount,
  userFacts,
  userHistoryLook,
  usersEmptyText,
  usersHref,
  userStatus,
  type AdminUser
} from "./usersState";

// Built from local parts, so the tests pass in any time zone.
const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min);
const now = at(2026, 11, 17, 15);
const inMinutes = (n: number) => new Date(now.getTime() + n * 60_000).toISOString();

type Store = NonNullable<AdminUser["store"]>;
const store = (more: Partial<Store> = {}): Store => ({ id: "s1", name: "SoundCraft Audio", slug: "soundcraft-audio", status: "APPROVED", suspendedWithAccount: false, ...more });
const user = (more: Partial<AdminUser> = {}): AdminUser => ({
  id: "u1",
  name: "Carlo Reyes",
  email: "carlo.reyes@example.com",
  emailVerified: true,
  role: "SELLER",
  adminRoles: [],
  status: "ACTIVE",
  joinedAt: at(2023, 1, 12).toISOString(),
  lastSignInAt: at(2026, 11, 17, 9, 12).toISOString(),
  suspended: null,
  twoFactor: { enabled: true, enabledAt: null, backupCodesLeft: 7 },
  google: false,
  lockedUntil: null,
  orders: 1204,
  openSessions: 2,
  store: store(),
  twoFactorReset: null,
  canSuspend: true,
  canReactivate: false,
  canResetTwoFactor: true,
  securityActivity: [],
  history: [],
  ...more
});

describe("the list", () => {
  it("keeps its tab, search and page in the address", () => {
    const view = { tab: "locked_suspended", q: "maria", page: 2 } as const;
    expect(usersHref(view)).toBe("/admin/users?tab=locked_suspended&q=maria&page=2");
    expect(parseListView(new URLSearchParams(usersHref(view).split("?")[1]), USER_TABS)).toEqual(view);
    expect(usersHref({ tab: "all", q: "", page: 1 })).toBe("/admin/users");
  });
  it("counts each tab", () => {
    const counts = { all: 9, customers: 5, sellers: 3, admins: 1, lockedSuspended: 2 };
    expect(USER_TABS.map((t) => userCount(t, counts))).toEqual([9, 5, 3, 1, 2]);
    expect(userCount("all", undefined)).toBeUndefined();
  });
  it("shows a lock with the minutes left, and Active once it's over", () => {
    const t = now.getTime();
    expect(userStatus({ status: "ACTIVE", lockedUntil: inMinutes(11.2) }, t)).toEqual({ label: "Locked · 12 min", variant: "deal" });
    expect(userStatus({ status: "ACTIVE", lockedUntil: inMinutes(-1) }, t).label).toBe("Active");
    expect(userStatus({ status: "SUSPENDED", lockedUntil: inMinutes(5) }, t).label).toBe("Suspended");
    expect([lockMinutes(null, t), lockMinutes(inMinutes(0), t), lockMinutes(inMinutes(0.1), t)]).toEqual([null, null, 1]);
  });
  it("says what was searched, and where", () => {
    expect(usersEmptyText({ tab: "sellers", q: "glow", page: 1 })).toEqual({ title: "No accounts match “glow”", message: "Searched names and email addresses in Sellers. A store's own name is searched on Stores." });
    expect(usersEmptyText({ tab: "locked_suspended", q: "", page: 1 }).title).toBe("No one is locked or suspended");
  });
});

describe("one account", () => {
  it("says who they are, as in Figma", () => {
    expect(accountLine(user(), "Jan 2023", now)).toBe("email verified · joined Jan 2023 · last sign-in today, 9:12 AM");
    expect(accountLine(user({ emailVerified: false, lastSignInAt: null }), "Jan 2023", now)).toBe("email not verified · joined Jan 2023 · never signed in");
  });
  it("lists the facts, with an admin's roles", () => {
    const { security, activity } = userFacts(user(), now.getTime());
    expect(security.map((f) => f.value)).toEqual(["On · 7 backup codes left", "Not connected", "2 devices"]);
    expect(activity.map((f) => f.value)).toEqual(["1,204", "Not locked"]);
    const other = userFacts(user({ role: "ADMIN", adminRoles: ["FINANCE", "SUPPORT"], twoFactor: { enabled: true, enabledAt: null, backupCodesLeft: 1 }, google: true, openSessions: 1, lockedUntil: at(2026, 11, 17, 15, 12).toISOString() }), now.getTime());
    expect(other.security.map((f) => f.value)).toEqual(["On · 1 backup code left", "Connected", "1 device"]);
    expect(other.activity.map((f) => f.value)).toEqual(["1,204", "Locked until 3:12 PM", "Support · Finance"]);
    expect(userFacts(user({ role: "ADMIN", twoFactor: { enabled: false, enabledAt: null, backupCodesLeft: 0 }, openSessions: 0 })).security.map((f) => f.value)).toEqual(["Off", "Not connected", "No devices"]);
  });
  it("links the store to where Support looks at it", () => {
    expect(storeLink(store())).toEqual({ text: "Live", to: "/admin/stores/s1" });
    expect(storeLink(store({ status: "SUSPENDED", suspendedWithAccount: true })).text).toBe("Down with the account");
    expect(storeLink(store({ status: "PENDING" }))).toEqual({ text: "Waiting for approval", to: "/admin/approvals/s1" });
    expect(storeLink(store({ status: "DRAFT" })).to).toBeNull();
  });
  it("says who suspended it and when, as far as it's known", () => {
    const when = at(2026, 11, 10).toISOString();
    expect([suspendedTitle({ at: when, by: "Sam Support", reason: "…" }, now), suspendedTitle({ at: null, by: null, reason: null }, now)]).toEqual(["Suspended by Sam Support on Nov 10", "Suspended"]);
    expect(resetText({ requestedAt: at(2026, 11, 17, 14).toISOString(), expiresAt: at(2026, 11, 18, 14).toISOString(), by: null }, now)).toBe(
      "Support sent the link on Nov 17, 2:00 PM. It works until Nov 18, 2:00 PM, and nothing changes until they open it."
    );
  });
  it("puts the security activity in words, also what the owner's own page leaves out", () => {
    expect(activityLook("LOGIN_OK")).toMatchObject({ title: "Signed in", tone: "ok" });
    expect(activityLook("LOGIN_FAILED")).toMatchObject({ title: "Wrong password or code", tone: "warn" });
    expect(activityLook("PASSKEY_ADDED")).toEqual({ icon: "info", tone: "info", title: "Passkey added" });
    const event = { type: "LOGIN_OK", at: at(2026, 11, 17, 9, 12).toISOString(), ip: "203.177.12.4", device: "Chrome on Windows", location: "Quezon City" as string | null };
    expect(activityDetail(event, now)).toBe("Chrome on Windows · Quezon City · Today, 9:12 AM");
    expect(activityDetail({ ...event, location: null }, now)).toBe("Chrome on Windows · 203.177.12.4 · Today, 9:12 AM");
  });
  it("puts the admin history in words, with the reason", () => {
    const look = (action: string, metadata: unknown) => userHistoryLook({ action, metadata, by: "Sam Support", at: "" });
    expect(look("user.suspend", { reason: "Fake listings.", storeSuspended: true })).toMatchObject({ title: "Suspended the account", note: "Fake listings. · their store too" });
    expect(look("user.two_factor_reset_requested", { identityCheck: "Video call." })).toMatchObject({ title: "Sent a two-step reset link", note: "Video call." });
    expect(look("admin.create", { roles: ["SUPPORT"], via: "command" })).toMatchObject({ title: "Made an admin", note: "Support · A command on the server" });
    expect(look("user.merge_orders", null)).toEqual({ icon: "info", title: "Merge orders", note: null });
  });
});

describe("the decisions", () => {
  it("say what happens to the store, only when there's one it touches", () => {
    expect(suspendText({ store: null })).toBe("They're signed out everywhere at once and can't sign in.");
    expect(suspendText({ store: store() })).toContain("Their store SoundCraft Audio is hidden from shoppers;");
    expect(suspendText({ store: store({ status: "SUSPENDED" }) })).not.toContain("SoundCraft");
    expect(reactivateText({ store: store({ status: "SUSPENDED", suspendedWithAccount: true }) })).toContain("is open to shoppers again too.");
    expect(reactivateText({ store: store({ status: "SUSPENDED" }) })).toContain("so it stays suspended.");
    expect(reactivateText({ store: store() })).toBe("They can sign in again, and get an email about it.");
  });
  it("need 10 to 500 characters", () => {
    expect([checkReason("  too short ", "Say why"), checkReason("long enough", "Say why"), checkReason("x".repeat(501), "Say why")]).toEqual(["Say why", undefined, "Use 500 characters or fewer"]);
  });
});

describe("Back to the list", () => {
  it("is the list as it was left, and only ever that list", () => {
    expect(backTo({ back: "/admin/users?tab=sellers&page=2" }, "/admin/users")).toBe("/admin/users?tab=sellers&page=2");
    for (const state of [null, undefined, "x", {}, { back: 3 }, { back: "/admin/usersx" }, { back: "https://example.com" }, { back: "/admin/stores" }]) expect(backTo(state, "/admin/users")).toBe("/admin/users");
  });
});
