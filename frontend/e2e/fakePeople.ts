import type { Page } from "@playwright/test";
import { err, fakeAdmin, invalid, REAUTH } from "./fakeAdmin";
import { json } from "./fakeApi";
import { NOW } from "./fakeSellerOrders";

// Admin → Users and Admin → Stores for the end-to-end tests, answered like the API (backend admin/users.service.ts and
// stores.service.ts): Support only; newest first, 20 a page. Suspending an account takes its live store down with it and
// reactivating brings that one back (a store Support suspended stays suspended); an admin's account is never changed.
// A two-step reset only sends a link: the owner confirms it. Renaming keeps the old address for this store. Every
// decision needs "Confirm it's you", after the other refusals.

type Log = { action: string; by: string; at: string; metadata: unknown };
type Person = {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  role: "CUSTOMER" | "SELLER" | "ADMIN";
  adminRoles: ("SUPPORT" | "FINANCE" | "MODERATION")[];
  status: "ACTIVE" | "SUSPENDED";
  joinedAt: string;
  lastSignInAt: string | null;
  suspended: { at: string | null; reason: string | null; by: string | null } | null;
  twoFactorAt: string | null;
  backupCodesLeft: number;
  google: boolean;
  lockedUntil: string | null;
  orders: number;
  openSessions: number;
  twoFactorReset: { requestedAt: string; expiresAt: string; by: string | null } | null;
  securityActivity: { type: string; at: string; ip: string | null; device: string; location: string | null }[];
  history: Log[];
};
type Shop = {
  id: string;
  ownerId: string;
  name: string;
  slug: string;
  status: "APPROVED" | "SUSPENDED" | "PENDING";
  category: string | null;
  shipsFrom: string | null;
  approvedAt: string | null;
  suspension: { at: string | null; cause: "ACCOUNT" | "ADMIN" | "WARNINGS"; reason: string | null; until: string | null } | null;
  rating: { average: number; count: number };
  followers: number;
  warnings: number;
  products: number;
  orders: number;
  payoutAccount: { method: "GCASH" | "BANK"; bankName: string | null; last4: string; verified: boolean } | null;
  previousAddresses: { slug: string; until: string }[];
  history: Log[];
};

const SAM = "Sam Support";
const ME = "Ops Admin";
export const personId = (n: number) => `0193b2c4-0000-7000-e000-${String(n).padStart(12, "0")}`;
export const shopId = (n: number) => `0193b2c4-0000-7000-f000-${String(n).padStart(12, "0")}`;
const now = NOW.toISOString();
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000).toISOString();
/** Like the API's storeSlug. */
const slugOf = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

export const person = (n: number, name: string, email: string, more: Partial<Person> = {}): Person => ({
  id: personId(n),
  name,
  email,
  emailVerified: true,
  role: "CUSTOMER",
  adminRoles: [],
  status: "ACTIVE",
  joinedAt: "2025-03-10T02:00:00.000Z",
  lastSignInAt: "2026-11-15T02:00:00.000Z",
  suspended: null,
  twoFactorAt: null,
  backupCodesLeft: 0,
  google: false,
  lockedUntil: null,
  orders: 0,
  openSessions: 0,
  twoFactorReset: null,
  securityActivity: [],
  history: [],
  ...more
});
export const shop = (n: number, ownerId: string, name: string, more: Partial<Shop> = {}): Shop => ({
  id: shopId(n),
  ownerId,
  name,
  slug: slugOf(name),
  status: "APPROVED",
  category: "Electronics",
  shipsFrom: "Quezon City",
  approvedAt: "2024-01-14T02:00:00.000Z",
  suspension: null,
  rating: { average: 4.9, count: 2310 },
  followers: 12_480,
  warnings: 0,
  products: 24,
  orders: 1284,
  payoutAccount: { method: "GCASH", bankName: null, last4: "4567", verified: true },
  previousAddresses: [],
  history: [],
  ...more
});

const CARLO = personId(1);
const JON = personId(4);
const MIA = personId(5);
/** Figma's people: the seller on "User Detail", a locked and a suspended customer, an admin, and more sellers. */
export const figmaPeople = (): Person[] => [
  person(1, "Carlo Reyes", "carlo.reyes@example.com", {
    role: "SELLER",
    joinedAt: "2023-01-12T02:00:00.000Z",
    lastSignInAt: "2026-11-17T01:12:00.000Z",
    twoFactorAt: "2023-01-12T03:00:00.000Z",
    backupCodesLeft: 7,
    orders: 14,
    openSessions: 2,
    securityActivity: [
      { type: "LOGIN_OK", at: "2026-11-17T01:12:00.000Z", ip: "203.177.12.4", device: "Chrome on Windows", location: "Quezon City" },
      { type: "LOCKED", at: "2026-11-14T14:03:00.000Z", ip: "112.198.4.20", device: "Safari on iPhone", location: "Manila" },
      { type: "LOGIN_FAILED", at: "2026-11-14T14:02:00.000Z", ip: "112.198.4.20", device: "Safari on iPhone", location: null },
      { type: "TWO_FA_ENABLED", at: "2023-01-12T03:00:00.000Z", ip: null, device: "Chrome on Windows", location: null }
    ],
    history: [{ action: "user.two_factor_reset_requested", by: SAM, at: "2026-11-02T02:00:00.000Z", metadata: { identityCheck: "Matched a selfie with the ID on file (video call)." } }]
  }),
  person(2, "Maria Santos", "maria.santos@example.com", { orders: 14 }),
  person(3, "Mark Tan", "mark.t@example.com", { joinedAt: "2026-10-03T02:00:00.000Z", orders: 3, lockedUntil: later(12) }),
  person(4, "Jon Cruz", "jon@example.com", { role: "SELLER", joinedAt: "2024-03-01T02:00:00.000Z", twoFactorAt: "2024-03-01T02:00:00.000Z", backupCodesLeft: 1 }),
  person(5, "Mia Lopez", "mia@example.com", { role: "SELLER", status: "SUSPENDED", joinedAt: "2026-09-01T02:00:00.000Z", twoFactorAt: "2026-09-01T02:00:00.000Z", suspended: { at: "2026-11-10T02:00:00.000Z", reason: "Selling counterfeit watches (3 buyer reports).", by: SAM } }),
  person(6, "Ops Admin", "ops@vendora.example", { role: "ADMIN", adminRoles: ["SUPPORT", "FINANCE"], joinedAt: "2023-01-02T02:00:00.000Z", twoFactorAt: "2023-01-02T02:00:00.000Z", backupCodesLeft: 10, openSessions: 1 })
];
/** Figma's stores: one live, one Support suspended, one down with its owner's account. */
export const figmaShops = (): Shop[] => [
  shop(1, CARLO, "SoundCraft Audio"),
  shop(2, JON, "Urban Threads PH", {
    status: "SUSPENDED",
    category: "Fashion",
    shipsFrom: "Pasig",
    approvedAt: "2024-03-05T02:00:00.000Z",
    suspension: { at: "2026-11-15T02:00:00.000Z", cause: "ADMIN", reason: "Counterfeit listings reported by 3 buyers.", until: null },
    rating: { average: 4.2, count: 812 },
    followers: 3402,
    warnings: 1,
    products: 57,
    payoutAccount: { method: "BANK", bankName: "BPI", last4: "2291", verified: true },
    previousAddresses: [{ slug: "urban-threads", until: "2025-06-10T02:00:00.000Z" }]
  }),
  shop(3, MIA, "GadgetHub Manila", { status: "SUSPENDED", approvedAt: "2026-09-10T02:00:00.000Z", suspension: { at: "2026-11-10T02:00:00.000Z", cause: "ACCOUNT", reason: null, until: null }, rating: { average: 0, count: 0 }, followers: 1, products: 12, orders: 1, payoutAccount: null })
];

const PAGE_SIZE = 20;
const RESERVED = ["admin", "official", "support", "store", "shop"];
const support = { role: "SUPPORT" } as const;
const conflict = (reason: string, message: string, field?: string) => err("CONFLICT", message, { details: { reason }, ...(field ? { fields: [{ path: field, message }] } : {}) });
const reason = (body: Record<string, unknown>, key: string, message: string) => (String(body[key] ?? "").trim().length < 10 ? invalid(key, message) : null);

export async function fakePeople(page: Page, { people = figmaPeople(), shops = figmaShops(), ...admin }: { people?: Person[]; shops?: Shop[] } & Parameters<typeof fakeAdmin>[1] = {}) {
  const base = await fakeAdmin(page, admin);
  const s = Object.assign(base, {
    people,
    shops,
    /** What went through: ["suspend", "Carlo Reyes", "Selling …"]. */
    decisions: [] as unknown[][],
    /** The lists asked for: "users sellers q=glow page=2". */
    lists: [] as string[],
    exports: [] as unknown[]
  });
  const shopOf = (p: Person) => s.shops.find((x) => x.ownerId === p.id);
  const ownerOf = (x: Shop) => s.people.find((p) => p.id === x.ownerId)!;
  const asked = (list: string, query: URLSearchParams) => {
    const [tab, q, pageNo] = [query.get("tab") ?? "all", query.get("q") ?? "", Number(query.get("page") ?? "1")];
    s.lists.push([list, tab, q && `q=${q}`, pageNo > 1 && `page=${pageNo}`].filter(Boolean).join(" "));
    return { tab, q: q.toLowerCase(), pageNo };
  };
  const paged = <T, V>(found: T[], pageNo: number, view: (x: T) => V) => ({
    items: found.slice((pageNo - 1) * PAGE_SIZE, pageNo * PAGE_SIZE).map(view),
    page: pageNo,
    pageSize: PAGE_SIZE,
    totalItems: found.length,
    totalPages: Math.ceil(found.length / PAGE_SIZE)
  });

  // --- users ---
  const inUserTab = (p: Person, tab: string) =>
    tab === "all" || (tab === "customers" && p.role === "CUSTOMER") || (tab === "sellers" && p.role === "SELLER") || (tab === "admins" && p.role === "ADMIN") || (tab === "locked_suspended" && (p.status === "SUSPENDED" || p.lockedUntil !== null));
  const userRow = (p: Person) => ({ id: p.id, name: p.name, email: p.email, role: p.role, adminRoles: p.adminRoles, twoFactor: p.twoFactorAt !== null, orders: p.orders, joinedAt: p.joinedAt, status: p.status, lockedUntil: p.lockedUntil });
  const userView = (p: Person) => {
    const x = shopOf(p);
    const changeable = p.role !== "ADMIN";
    const { twoFactorAt, backupCodesLeft, ...rest } = p;
    return {
      ...rest,
      twoFactor: { enabled: twoFactorAt !== null, enabledAt: twoFactorAt, backupCodesLeft },
      store: x ? { id: x.id, name: x.name, slug: x.slug, status: x.status, suspendedWithAccount: x.suspension?.cause === "ACCOUNT" } : null,
      canSuspend: changeable && p.status === "ACTIVE",
      canReactivate: changeable && p.status === "SUSPENDED",
      canResetTwoFactor: changeable && p.status === "ACTIVE" && twoFactorAt !== null
    };
  };
  const log = (to: Log[], action: string, metadata: unknown) => to.unshift({ action, by: ME, at: now, metadata });
  const NO_USER = err("NOT_FOUND", "This account doesn't exist.");

  await s.on("GET", /^\/users$/, support, (r, { query }) => {
    const { tab, q, pageNo } = asked("users", query);
    const found = s.people.filter((p) => inUserTab(p, tab) && (!q || p.name.toLowerCase().includes(q) || p.email.includes(q))).sort((a, b) => b.joinedAt.localeCompare(a.joinedAt));
    const n = (t: string) => s.people.filter((p) => inUserTab(p, t)).length;
    return json(r, 200, { ...paged(found, pageNo, userRow), counts: { all: n("all"), customers: n("customers"), sellers: n("sellers"), admins: n("admins"), lockedSuspended: n("locked_suspended") } });
  });
  await s.on("POST", /^\/users\/export$/, support, (r, { body }) => {
    s.exports.push(body);
    return r.fulfill({ status: 200, contentType: "text/csv; charset=utf-8", headers: { "content-disposition": `attachment; filename="vendora-users-${String(body.tab)}-2026-11-17.csv"` }, body: "﻿Name,Email\r\nMaria Santos,maria.santos@example.com\r\n" });
  });
  // An id that isn't one is a 400, like the API's check.
  await s.on("GET", /^\/users\/([^/]+)$/, support, (r, { params }) => {
    if (!/^[0-9a-f-]{36}$/.test(params[0]!)) return json(r, 400, invalid("userId", "User not found"));
    const p = s.people.find((x) => x.id === params[0]);
    return p ? json(r, 200, { user: userView(p) }) : json(r, 404, NO_USER);
  });
  await s.on("POST", /^\/users\/([^/]+)\/(suspend|reactivate|two-factor-reset)$/, support, (r, { params, body }) => {
    const p = s.people.find((x) => x.id === params[0]);
    const what = params[1];
    if (what === "suspend") {
      const bad = reason(body, "reason", "Say why (10 characters or more; the person is told)");
      if (bad) return json(r, 400, bad);
    }
    if (what === "two-factor-reset") {
      const bad = reason(body, "identityCheck", "Write how you checked who they are (10 characters or more)");
      if (bad) return json(r, 400, bad);
    }
    if (!p) return json(r, 404, NO_USER);
    if (p.role === "ADMIN") return json(r, 403, err("FORBIDDEN", "Admin accounts change only with the server command (npm run admin:remove).", { details: { reason: "admin_target" } }));
    if (what === "suspend" && p.status === "SUSPENDED") return json(r, 409, conflict("already_suspended", "This account is already suspended."));
    if (what === "reactivate" && p.status !== "SUSPENDED") return json(r, 409, conflict("not_suspended", "This account isn't suspended."));
    if (what === "two-factor-reset" && !p.twoFactorAt) return json(r, 409, conflict("two_factor_off", "Two-step verification is already off on this account."));
    if (!s.confirmed) return json(r, 403, REAUTH);
    const x = shopOf(p);
    if (what === "suspend") {
      const down = x?.status === "APPROVED";
      Object.assign(p, { status: "SUSPENDED", suspended: { at: now, reason: body.reason, by: ME }, openSessions: 0, twoFactorReset: null });
      if (x && down) Object.assign(x, { status: "SUSPENDED", suspension: { at: now, cause: "ACCOUNT", reason: null, until: null } });
      log(p.history, "user.suspend", { reason: body.reason, storeSuspended: down });
      s.decisions.push(["suspend", p.name, body.reason]);
    } else if (what === "reactivate") {
      const up = x?.suspension?.cause === "ACCOUNT";
      Object.assign(p, { status: "ACTIVE", suspended: null });
      if (x && up) Object.assign(x, { status: "APPROVED", suspension: null });
      log(p.history, "user.reactivate", { storeReactivated: up });
      s.decisions.push(["reactivate", p.name]);
    } else {
      p.twoFactorReset = { requestedAt: now, expiresAt: later(24 * 60), by: ME };
      log(p.history, "user.two_factor_reset_requested", { identityCheck: body.identityCheck });
      s.decisions.push(["reset", p.name, body.identityCheck]);
    }
    return json(r, 200, { user: userView(p) });
  });

  // --- stores ---
  const open = (x: Shop) => x.status === "APPROVED" || x.status === "SUSPENDED";
  const inStoreTab = (x: Shop, tab: string) => open(x) && (tab === "all" || (tab === "live" ? x.status === "APPROVED" : x.status === "SUSPENDED"));
  const owner = (x: Shop) => {
    const { id, name, email, status } = ownerOf(x);
    return { id, name, email, status };
  };
  const storeRow = (x: Shop) => {
    const { id, name, email } = owner(x);
    return { id: x.id, name: x.name, slug: x.slug, logoUrl: null, owner: { id, name, email }, category: x.category, products: x.products, rating: x.rating, followers: x.followers, status: x.status, suspendedCause: x.suspension?.cause ?? null, approvedAt: x.approvedAt };
  };
  const storeView = ({ ownerId: _owner, ...x }: Shop) => ({ ...x, logoUrl: null, owner: owner({ ownerId: _owner, ...x }), canSuspend: x.status === "APPROVED", canReactivate: x.status === "SUSPENDED" && x.suspension?.cause !== "ACCOUNT" });
  const NO_STORE = err("NOT_FOUND", "This store doesn't exist (applications are on Seller approvals).");

  await s.on("GET", /^\/stores$/, support, (r, { query }) => {
    const { tab, q, pageNo } = asked("stores", query);
    const found = s.shops
      .filter((x) => inStoreTab(x, tab) && (!q || [x.name.toLowerCase(), x.slug, ownerOf(x).name.toLowerCase(), ownerOf(x).email].some((t) => t.includes(q))))
      .sort((a, b) => (b.approvedAt ?? "").localeCompare(a.approvedAt ?? ""));
    const n = (t: string) => s.shops.filter((x) => inStoreTab(x, t)).length;
    return json(r, 200, { ...paged(found, pageNo, storeRow), counts: { live: n("live"), suspended: n("suspended"), all: n("all") } });
  });
  await s.on("GET", /^\/stores\/([^/]+)$/, support, (r, { params }) => {
    if (!/^[0-9a-f-]{36}$/.test(params[0]!)) return json(r, 400, invalid("storeId", "Store not found"));
    const x = s.shops.find((y) => y.id === params[0] && open(y));
    return x ? json(r, 200, { store: storeView(x) }) : json(r, 404, NO_STORE);
  });
  await s.on("POST", /^\/stores\/([^/]+)\/(suspend|reactivate|rename)$/, support, (r, { params, body }) => {
    const x = s.shops.find((y) => y.id === params[0] && open(y));
    const what = params[1];
    if (what === "suspend") {
      const bad = reason(body, "reason", "Say why (10 characters or more; the seller is told)");
      if (bad) return json(r, 400, bad);
    }
    const name = String(body.name ?? "");
    if (what === "rename" && (name.length < 3 || name.length > 40)) return json(r, 400, invalid("name", "Use at least 3 characters"));
    if (!x) return json(r, 404, NO_STORE);
    if (what === "suspend" && x.status !== "APPROVED") return json(r, 409, conflict("not_live", "This store is already suspended."));
    if (what === "reactivate" && x.status !== "SUSPENDED") return json(r, 409, conflict("not_suspended", "This store isn't suspended."));
    if (what === "reactivate" && x.suspension?.cause === "ACCOUNT") return json(r, 409, conflict("suspended_with_account", "This store went down with its owner's account. Reactivate the account (Users) instead."));
    const slug = slugOf(name);
    if (what === "rename" && (RESERVED.includes(slug) || slug.includes("vendora"))) return json(r, 409, conflict("name_reserved", "This name is reserved. Please choose another.", "name"));
    if (!s.confirmed) return json(r, 403, REAUTH);
    // Whether the name is taken is checked last, in the same transaction as the change.
    if (what === "rename" && s.shops.some((y) => y !== x && (y.slug === slug || y.previousAddresses.some((a) => a.slug === slug)))) {
      return json(r, 409, conflict("name_taken", "This store name is taken (or was another store's name). Please choose another.", "name"));
    }
    if (what === "suspend") {
      Object.assign(x, { status: "SUSPENDED", suspension: { at: now, cause: "ADMIN", reason: body.reason, until: null } });
      log(x.history, "store.suspend", { reason: body.reason });
      s.decisions.push(["suspend", x.name, body.reason]);
    } else if (what === "reactivate") {
      Object.assign(x, { status: "APPROVED", suspension: null });
      log(x.history, "store.reactivate", {});
      s.decisions.push(["reactivate", x.name]);
    } else {
      s.decisions.push(["rename", x.name, name]);
      if (slug !== x.slug) x.previousAddresses = [{ slug: x.slug, until: now }, ...x.previousAddresses.filter((a) => a.slug !== slug)];
      Object.assign(x, { name, slug });
      log(x.history, "store.rename", { to: { name, slug } });
    }
    return json(r, 200, { store: storeView(x) });
  });
  return s;
}
