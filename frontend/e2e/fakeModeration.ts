import type { Page } from "@playwright/test";
import { err, fakeAdmin, invalid } from "./fakeAdmin";
import { json } from "./fakeApi";
import { NOW } from "./fakeSellerOrders";

// Admin → Product moderation for the end-to-end tests, answered like the API (backend admin/moderation.service.ts):
// Moderation only, 20 a page; reports grouped per listing. Keep and Remove close everything open about a listing; a
// second warning within 90 days suspends a live store for 7 days at once; Restore brings a listing back inactive and may
// take its warning back. No "Confirm it's you": these decisions move no money.

type Source = "BUYER_REPORT" | "AI";
type Flag = { id: string; source: Source; reason: string; message: string | null; riskScore: number | null; reporter: string | null; order: string | null; status: "OPEN" | "KEPT" | "REMOVED"; at: string; decidedAt: string | null; decidedBy: string | null };
type Check = { state: "checked" | "waiting" | "outdated" | "not_checked"; riskScore: number | null; reason: string | null; declined: boolean; checkedAt: string; note: string | null; quotes: string[]; withPhoto: boolean };
type Store = { id: string; name: string; slug: string; status: "APPROVED" | "SUSPENDED"; cause: "WARNINGS" | "ADMIN" | null; until: string | null; approvedAt: string | null; warnings: { id: string; reason: string; at: string; productId: string }[] };
type Item = {
  id: string;
  title: string;
  status: "DRAFT" | "ACTIVE" | "ARCHIVED" | "REMOVED";
  description: string;
  imageUrl: string | null;
  priceCentavos: number | null;
  removed: { at: string | null; reason: string | null; by: string | null } | null;
  store: Store;
  flags: Flag[];
  check: Check | null;
  /** Never checked, or waiting for the first one. */
  noCheck?: "waiting";
};

const ME = "Ops Admin";
const DAY = 86_400_000;
const now = NOW.toISOString();
const back = (days: number) => new Date(NOW.getTime() - days * DAY).toISOString();
export const listingId = (n: number) => `0193b2c4-0000-7000-b000-${String(n).padStart(12, "0")}`;
const LABEL: Record<string, string> = {
  COUNTERFEIT: "Counterfeit or fake",
  MISLEADING: "Photos or description don't match",
  PROHIBITED: "Prohibited item",
  MISSING_PERMIT: "Missing permit (e.g. FDA registration)",
  OFFENSIVE: "Offensive",
  OTHER: "Something else",
  AI_DECLINED: "Vendora AI couldn't check it",
  NONE: "Looks fine"
};

let next = 1;
const uid = () => listingId(90_000 + next++);
const report = (reason: string, reporter: string | null, at: string, more: Partial<Flag> = {}): Flag => ({ id: uid(), source: "BUYER_REPORT", reason, message: null, riskScore: null, reporter, order: null, status: "OPEN", at, decidedAt: null, decidedBy: null, ...more });
const aiFlag = (reason: string, riskScore: number | null, at: string): Flag => ({ ...report(reason, null, at), source: "AI", riskScore });
export const shopOf = (n: number, name: string, more: Partial<Store> = {}): Store => ({ id: listingId(5000 + n), name, slug: name.toLowerCase().replace(/[^a-z]+/g, "-"), status: "APPROVED", cause: null, until: null, approvedAt: "2026-09-10T02:00:00.000Z", warnings: [], ...more });
export const listing = (n: number, title: string, store: Store, photo: string | null, more: Partial<Item> = {}): Item => ({
  id: listingId(n),
  title,
  status: "ACTIVE",
  description: `${title}. Ships the next day.`,
  imageUrl: photo && `/images/products/${photo}.webp`,
  priceCentavos: 129_900,
  removed: null,
  store,
  flags: [],
  check: null,
  ...more
});

/** Figma's queues: four reported listings, three AI flags, and two decided ones. */
export function figmaListings(): Item[] {
  const gadgets = shopOf(1, "GadgetHub Manila", { warnings: [{ id: uid(), reason: "Photos of another brand's watch.", at: "2026-11-02T03:00:00.000Z", productId: listingId(77) }] });
  const scent = shopOf(2, "Scent & Co.", { approvedAt: "2025-04-01T02:00:00.000Z" });
  const glow = shopOf(3, "Glowup Manila", { approvedAt: "2026-06-03T02:00:00.000Z" });
  const sol = shopOf(4, "Sol Deals PH", { approvedAt: "2026-10-05T02:00:00.000Z" });
  return [
    listing(1, "Smart Watch Ultra 49mm Titanium — Original", gadgets, "smartwatch", {
      flags: [
        report("COUNTERFEIT", "Maria S.", "2026-11-16T04:00:00.000Z", { message: "Box says a different brand and the strap broke after a day.", order: "VD-21288" }),
        report("COUNTERFEIT", "Paolo R.", "2026-11-15T05:00:00.000Z", { message: "Not the watch in the photos.", order: "VD-21243" }),
        report("MISLEADING", "Andrea L.", "2026-11-15T01:00:00.000Z")
      ],
      check: { state: "checked", riskScore: 88, reason: "COUNTERFEIT", declined: false, checkedAt: "2026-11-12T02:00:00.000Z", note: "“Original” on a ₱1,299 titanium Ultra-style watch", quotes: [], withPhoto: true }
    }),
    listing(2, "Rose Veil EDP 100ml", scent, "perfume", { flags: [report("MISLEADING", "Jessa D.", back(3)), report("MISLEADING", "Mark T.", back(2))], noCheck: "waiting" }),
    listing(3, "Whitening Serum 50ml", glow, "serum", { flags: [report("MISSING_PERMIT", null, back(5), { message: "No FDA number anywhere." })] }),
    listing(4, "Designer-style Aviators", sol, "sunglasses", { flags: [report("COUNTERFEIT", "Nico A.", back(1))] }),
    listing(5, "Ray-Ban Aviator Class A 1:1 · Mirror Quality", sol, "sunglasses", {
      priceCentavos: 89_900,
      flags: [aiFlag("COUNTERFEIT", 94, "2026-11-16T06:14:00.000Z")],
      check: {
        state: "checked",
        riskScore: 94,
        reason: "COUNTERFEIT",
        declined: false,
        checkedAt: "2026-11-16T06:14:00.000Z",
        note: "The title and description call it a “Class A 1:1” copy of Ray-Ban Aviators, and ₱899 is far below the price of a genuine pair.",
        quotes: ["Class A 1:1", "mirror quality", "same as original"],
        withPhoto: true
      }
    }),
    listing(6, "Pheromone Spray Extra Strong", scent, "perfume", { flags: [aiFlag("AI_DECLINED", null, back(2))], check: { state: "checked", riskScore: null, reason: null, declined: true, checkedAt: back(2), note: null, quotes: [], withPhoto: false } }),
    listing(7, "Whitening Serum 50ml · No Side Effects", glow, "serum", {
      flags: [aiFlag("MISSING_PERMIT", 81, back(1))],
      check: { state: "waiting", riskScore: 81, reason: "MISSING_PERMIT", declined: false, checkedAt: back(1), note: "Skin whitening products need an FDA notification number; none is given.", quotes: ["no side effects"], withPhoto: false }
    }),
    listing(8, "Copper Wire Bracelet", scent, null, { flags: [report("OTHER", "Liza M.", back(9), { status: "KEPT", decidedAt: back(8), decidedBy: "Mo Moderator" })], check: { state: "outdated", riskScore: 5, reason: "NONE", declined: false, checkedAt: back(20), note: "Nothing unusual.", quotes: [], withPhoto: false }, status: "ARCHIVED" })
  ];
}

const PAGE_SIZE = 20;
const label = (reason: string | null) => (reason === null ? null : (LABEL[reason] ?? reason));
const risky = (c: Check) => c.declined || (c.riskScore ?? 0) >= 70;
const summary = (c: Check) => ({ riskScore: c.riskScore, reason: c.reason, label: c.declined ? label("AI_DECLINED") : label(c.reason), declined: c.declined, risky: risky(c), checkedAt: c.checkedAt });
const within90 = (s: Store) => s.warnings.filter((w) => Date.parse(w.at) > NOW.getTime() - 90 * DAY);

function view(p: Item) {
  const open = p.flags.filter((f) => f.status === "OPEN").length;
  const s = p.store;
  return {
    product: { id: p.id, title: p.title, slug: "listing", status: p.status, description: p.description, imageUrl: p.imageUrl, priceCentavos: p.priceCentavos, removed: p.removed },
    store: { id: s.id, name: s.name, slug: s.slug, status: s.status, suspendedForWarningsUntil: s.cause === "WARNINGS" ? s.until : null, approvedAt: s.approvedAt, warningsIn90Days: within90(s).length, warnings: s.warnings.map((w) => ({ id: w.id, reason: w.reason, at: w.at, thisListing: w.productId === p.id })) },
    reports: [...p.flags].sort((a, b) => b.at.localeCompare(a.at)).map((f) => ({ ...f, label: label(f.reason) })),
    aiCheck: p.check ? { state: p.check.state, result: { ...summary(p.check), note: p.check.note, quotes: p.check.quotes, withPhoto: p.check.withPhoto, model: "claude" } } : { state: p.noCheck ?? "not_checked", result: null },
    openReports: open,
    canKeep: open > 0,
    canRemove: p.status !== "REMOVED",
    canRestore: p.status === "REMOVED",
    history: []
  };
}

export async function fakeModeration(page: Page, { listings = figmaListings(), ...admin }: { listings?: Item[] } & Parameters<typeof fakeAdmin>[1] = {}) {
  const base = await fakeAdmin(page, admin);
  const s = Object.assign(base, { listings, /** "open q=glow page=2" */ lists: [] as string[], /** ["remove", title, reason, warn] */ decisions: [] as unknown[][] });
  const rule = { role: "MODERATION" } as const;
  const find = (id: string | undefined) => s.listings.find((p) => p.id === id);
  const missing = err("NOT_FOUND", "This listing doesn't exist.");

  await s.on("GET", /^\/moderation$/, rule, (r, { query }) => {
    const tab = query.get("tab") ?? "open";
    const q = (query.get("q") ?? "").toLowerCase();
    const pageNo = Number(query.get("page") ?? "1");
    s.lists.push([tab, q && `q=${q}`, pageNo > 1 && `page=${pageNo}`].filter(Boolean).join(" "));
    const mine = (p: Item, t: string) => p.flags.filter((f) => (t === "resolved" ? f.status !== "OPEN" : f.status === "OPEN" && f.source === (t === "ai" ? "AI" : "BUYER_REPORT")));
    const oldest = (p: Item) => mine(p, tab).map((f) => f.at).sort()[0] ?? "";
    const decided = (p: Item) => mine(p, tab).map((f) => f.decidedAt ?? "").sort().at(-1) ?? "";
    const found = s.listings
      .filter((p) => mine(p, tab).length > 0 && (!q || p.title.toLowerCase().includes(q) || p.store.name.toLowerCase().includes(q)))
      .sort((a, b) =>
        tab === "resolved"
          ? decided(b).localeCompare(decided(a))
          : tab === "ai"
            ? (b.check?.riskScore ?? 101) - (a.check?.riskScore ?? 101) // declined ones, no score, first
            : mine(b, tab).length - mine(a, tab).length || oldest(a).localeCompare(oldest(b))
      );
    const n = (t: string) => s.listings.filter((p) => mine(p, t).length > 0).length;
    return json(r, 200, {
      items: found.slice((pageNo - 1) * PAGE_SIZE, pageNo * PAGE_SIZE).map((p) => {
        const flags = mine(p, tab);
        const reasons = [...new Set(flags.map((f) => f.reason))].map((reason) => ({ reason, label: label(reason), count: flags.filter((f) => f.reason === reason).length }));
        return {
          product: { id: p.id, title: p.title, slug: "listing", status: p.status, imageUrl: p.imageUrl },
          store: { id: p.store.id, name: p.store.name, slug: p.store.slug },
          reports: flags.length,
          fromBuyers: flags.filter((f) => f.order).length,
          reasons: reasons.sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason)),
          firstReportedAt: oldest(p),
          decidedAt: tab === "resolved" ? decided(p) : null,
          ai: p.check ? summary(p.check) : null
        };
      }),
      counts: { open: n("open"), ai: n("ai"), resolved: n("resolved") },
      page: pageNo,
      pageSize: PAGE_SIZE,
      totalItems: found.length,
      totalPages: Math.ceil(found.length / PAGE_SIZE)
    });
  });

  await s.on("GET", /^\/moderation\/([^/]+)$/, rule, (r, { params }) => {
    if (!/^[0-9a-f-]{36}$/.test(params[0]!)) return json(r, 400, invalid("productId", "Listing not found"));
    const p = find(params[0]);
    return p ? json(r, 200, { listing: view(p) }) : json(r, 404, missing);
  });

  const decide = (p: Item, status: "KEPT" | "REMOVED") => p.flags.forEach((f) => f.status === "OPEN" && Object.assign(f, { status, decidedAt: now, decidedBy: ME }));
  /** The second warning within 90 days suspends a live store for 7 days, at once. */
  const warn = (p: Item, reason: string) => {
    p.store.warnings.unshift({ id: uid(), reason, at: now, productId: p.id });
    if (within90(p.store).length >= 2 && p.store.status === "APPROVED") Object.assign(p.store, { status: "SUSPENDED", cause: "WARNINGS", until: new Date(NOW.getTime() + 7 * DAY).toISOString() });
  };

  await s.on("POST", /^\/moderation\/([^/]+)\/keep$/, rule, (r, { params, body }) => {
    const p = find(params[0]);
    if (!p) return json(r, 404, missing);
    const warning = typeof body.warning === "string" ? body.warning.trim() : null;
    if (warning !== null && warning.length < 10) return json(r, 400, invalid("warning", "Say why you're warning the seller (10 characters or more; the seller is told)"));
    if (!p.flags.some((f) => f.status === "OPEN")) return json(r, 409, err("CONFLICT", "This listing has no open reports any more. Reload to see who decided.", { details: { reason: "nothing_open" } }));
    decide(p, "KEPT");
    if (warning) warn(p, warning);
    s.decisions.push(["keep", p.title, warning]);
    return json(r, 200, { listing: view(p) });
  });
  await s.on("POST", /^\/moderation\/([^/]+)\/remove$/, rule, (r, { params, body }) => {
    const p = find(params[0]);
    if (!p) return json(r, 404, missing);
    const reason = String(body.reason ?? "").trim();
    if (reason.length < 10 || /^x+$/.test(reason)) return json(r, 400, invalid("reason", "Say why it's removed (10 characters or more; the seller is told)"));
    if (p.status === "REMOVED") return json(r, 409, err("CONFLICT", "This listing is already removed.", { details: { reason: "already_removed" } }));
    Object.assign(p, { status: "REMOVED", removed: { at: now, reason, by: ME } });
    decide(p, "REMOVED");
    if (body.warn === true) warn(p, reason);
    s.decisions.push(["remove", p.title, reason, body.warn]);
    return json(r, 200, { listing: view(p) });
  });
  await s.on("POST", /^\/moderation\/([^/]+)\/restore$/, rule, (r, { params, body }) => {
    const p = find(params[0]);
    if (!p) return json(r, 404, missing);
    if (p.status !== "REMOVED") return json(r, 409, err("CONFLICT", "This listing isn't removed.", { details: { reason: "not_removed" } }));
    Object.assign(p, { status: "ARCHIVED", removed: null });
    if (body.withdrawWarning === true) {
      const w = p.store.warnings.findIndex((x) => x.productId === p.id);
      if (w >= 0) p.store.warnings.splice(w, 1);
      if (p.store.cause === "WARNINGS" && within90(p.store).length < 2) Object.assign(p.store, { status: "APPROVED", cause: null, until: null });
    }
    s.decisions.push(["restore", p.title, body.withdrawWarning]);
    return json(r, 200, { listing: view(p) });
  });
  return s;
}
