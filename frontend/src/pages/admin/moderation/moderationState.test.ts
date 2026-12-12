import { describe, expect, it } from "vitest";
import { aiPanel, emptyText, listingHref, listingStatus, moderationHref, openTitle, ownWarning, parseView, queueLook, removedText, reportLook, splitReports, storeSince, suspendedNow, suspendedText, waitingBadges, warnEffect, warningsText, type Listing, type QueueRow, type Report } from "./moderationState";

const NOW = new Date("2026-11-17T15:00:00+08:00");
const AT = "2026-11-15T12:00:00+08:00";

const report = (more: Partial<Report> = {}): Report => ({ id: "r", source: "BUYER_REPORT", reason: "COUNTERFEIT", label: "Counterfeit or fake", message: null, riskScore: null, reporter: "Maria S.", order: null, status: "OPEN", at: AT, decidedAt: null, decidedBy: null, ...more });
const flag = (more: Partial<Report> = {}) => report({ source: "AI", reporter: null, riskScore: 94, ...more });
const store = (more: Partial<Listing["store"]> = {}): Listing["store"] => ({ id: "s", name: "GadgetHub Manila", slug: "g", status: "APPROVED", suspendedForWarningsUntil: null, approvedAt: "2026-09-10T02:00:00.000Z", warningsIn90Days: 0, warnings: [], ...more });
const product = (more: Partial<Listing["product"]> = {}): Listing["product"] => ({ id: "p", title: "Watch", slug: "w", status: "ACTIVE", description: "", imageUrl: null, priceCentavos: 129_900, removed: null, ...more });
const warning = (more: Partial<Listing["store"]["warnings"][number]> = {}) => ({ id: "w", reason: "Fake photos.", at: "2026-11-02T03:00:00.000Z", thisListing: false, ...more });
const row = (more: Partial<QueueRow> = {}): QueueRow => ({
  product: { id: "p", title: "Watch", slug: "w", status: "ACTIVE", imageUrl: null },
  store: { id: "s", name: "GadgetHub Manila", slug: "g" },
  reports: 3,
  fromBuyers: 2,
  reasons: [{ reason: "COUNTERFEIT", label: "Counterfeit or fake", count: 2 }],
  firstReportedAt: AT,
  decidedAt: null,
  ai: null,
  ...more
});
const check = (more: Partial<NonNullable<Listing["aiCheck"]["result"]>> = {}) => ({ riskScore: 88, reason: "COUNTERFEIT", label: "Counterfeit or fake", declined: false, risky: true, checkedAt: "2026-11-12T10:00:00+08:00", note: "Too cheap.", quotes: [], withPhoto: true, model: "claude", ...more });

describe("the address", () => {
  it("keeps the tab, search and page, for the queue and for a listing beside it", () => {
    const view = parseView(new URLSearchParams("tab=ai&q=glow&page=2"));
    expect(view).toEqual({ tab: "ai", q: "glow", page: 2 });
    expect(moderationHref(view)).toBe("/admin/moderation?tab=ai&q=glow&page=2");
    expect(moderationHref(view, "p1")).toBe("/admin/moderation/p1?tab=ai&q=glow&page=2");
    expect(moderationHref(parseView(new URLSearchParams("tab=nope")))).toBe("/admin/moderation");
    expect([listingHref("p1"), listingHref("p1", "ai")]).toEqual(["/admin/moderation/p1", "/admin/moderation/p1?tab=ai"]);
  });
});

describe("the queue", () => {
  it("counts what waits in the top bar", () => {
    expect(waitingBadges({ open: 9, ai: 3, resolved: 0 }).map((b) => b.label)).toEqual(["9 listings reported", "3 AI flags"]);
    expect(waitingBadges({ open: 1, ai: 0, resolved: 4 }).map((b) => b.label)).toEqual(["1 listing reported"]);
    expect(waitingBadges(undefined)).toEqual([]);
  });

  it("says who, how many and why on each tab", () => {
    expect(queueLook(row(), "open")).toEqual({ line: "GadgetHub Manila · 3 reports", badge: { label: "Counterfeit or fake", variant: "deal" } });
    const two = [
      { reason: "MISSING_PERMIT", label: "", count: 1 },
      { reason: "OTHER", label: "", count: 1 }
    ];
    expect(queueLook(row({ reports: 1, reasons: two }), "open")).toEqual({ line: "GadgetHub Manila · 1 report", badge: { label: "Missing permit +1", variant: "neutral" } });
    const ai = { riskScore: 94, reason: "COUNTERFEIT" as const, label: "", declined: false, risky: true, checkedAt: AT };
    expect(queueLook(row({ ai }), "ai")).toEqual({ line: "GadgetHub Manila · Counterfeit or fake", badge: { label: "Risk 94", variant: "deal" } });
    const declined = row({ reasons: [{ reason: "AI_DECLINED", label: "", count: 1 }], ai: { ...ai, riskScore: null, reason: null, declined: true } });
    expect(queueLook(declined, "ai")).toEqual({ line: "GadgetHub Manila · Vendora AI couldn't check it", badge: { label: "No score", variant: "neutral" } });
  });

  it("shows how a decided listing is now, not only what was decided", () => {
    const decided = (status: QueueRow["product"]["status"]) => queueLook(row({ decidedAt: AT, product: { ...row().product, status } }), "resolved", NOW);
    expect(decided("REMOVED")).toEqual({ line: "GadgetHub Manila · decided Nov 15", badge: { label: "Removed", variant: "danger" } });
    expect([decided("ACTIVE").badge.label, decided("ARCHIVED").badge.label]).toEqual(["Live", "Inactive"]);
  });

  it("says why it's empty", () => {
    expect(emptyText({ tab: "ai", q: "", page: 1 }).title).toBe("No AI flags");
    expect(emptyText({ tab: "resolved", q: "glow", page: 1 })).toEqual({ title: "No listings match “glow”", message: "Searched listing titles and store names in Decided." });
  });
});

describe("one listing", () => {
  it("is live only when it's active and its store is too", () => {
    const at = (p: Partial<Listing["product"]>, s: Partial<Listing["store"]> = {}) => listingStatus({ product: product(p), store: store(s) });
    expect(at({})).toEqual({ label: "Live: shoppers can see it", variant: "success", live: true });
    expect(at({}, { status: "SUSPENDED" })).toMatchObject({ label: "Hidden: its store isn't live", live: false });
    expect(at({ status: "REMOVED" }, { status: "SUSPENDED" })).toMatchObject({ label: "Removed: shoppers can't see it", live: false });
    expect([at({ status: "ARCHIVED" }).label, at({ status: "DRAFT" }).label]).toEqual(["Inactive: shoppers can't see it", "Draft: shoppers can't see it"]);
  });

  it("tells the store's warnings and suspension", () => {
    expect(storeSince(store())).toBe("seller since Sep 2026 · no warnings");
    expect(warningsText(store(), NOW)).toBeNull();
    const one = store({ warningsIn90Days: 1, warnings: [warning()] });
    expect(storeSince(one)).toBe("seller since Sep 2026");
    expect(warningsText(one, NOW)).toBe("1 warning in the last 90 days · Nov 2: “Fake photos.”");
    expect(warningsText(store({ warningsIn90Days: 2, warnings: [warning({ reason: "Again." }), warning()] }), NOW)).toBe("2 warnings in the last 90 days · the latest Nov 2: “Again.”");
    expect(suspendedText(store({ suspendedForWarningsUntil: "2026-11-24T07:00:00.000Z" }), NOW)).toBe("The store is suspended for its warnings until Nov 24");
    expect(ownWarning(one)).toBeNull();
    expect(ownWarning(store({ warnings: [warning(), warning({ id: "mine", thisListing: true })] }))?.id).toBe("mine");
  });

  it("says who removed it, when and why", () => {
    expect(removedText({ product: product() }, NOW)).toBeNull();
    expect(removedText({ product: product({ removed: { at: AT, reason: "Fake.", by: "Mo" } }) }, NOW)).toEqual({ title: "Removed by Mo on Nov 15", reason: "Fake." });
    expect(removedText({ product: product({ removed: { at: null, reason: null, by: null } }) }, NOW)).toEqual({ title: "Removed", reason: null });
  });

  it("counts open reports, buyers and AI flags", () => {
    const { open, decided } = splitReports([report({ order: "VD-1" }), report({ order: "VD-2" }), report(), report({ status: "KEPT" })]);
    expect([open.length, decided.length]).toEqual([3, 1]);
    expect(openTitle(open)).toBe("3 open reports · 2 from buyers");
    expect(openTitle([report({ order: "VD-1" }), flag()])).toBe("1 open report · 1 from a buyer · 1 AI flag");
    expect(openTitle([flag()])).toBe("1 open flag · from Vendora AI");
    expect(openTitle([])).toBe("No open reports");
  });

  it("words each report; buyers stand out", () => {
    expect(reportLook(report({ message: "Not the watch.", order: "VD-21243" }), true, NOW)).toEqual({ icon: "message", tone: "warn", title: "Counterfeit or fake · “Not the watch.”", detail: "Maria S. · bought it (order VD-21243) · Nov 15" });
    expect(reportLook(report({ reporter: null }), true, NOW)).toMatchObject({ tone: "info", title: "Counterfeit or fake", detail: "A closed account · Nov 15" });
    expect(reportLook(report({ status: "KEPT", decidedAt: "2026-11-16T04:00:00.000Z", decidedBy: "Mo" }), true, NOW).detail).toBe("Maria S. · Nov 15 · kept by Mo on Nov 16");
    expect(reportLook(flag(), true, NOW)).toEqual({ icon: "sparkles", tone: "ai", title: "Counterfeit or fake · risk 94", detail: "Vendora AI · Nov 15 · the listing stays live until you decide" });
    expect(reportLook(flag({ riskScore: null, label: "Vendora AI couldn't check it" }), false, NOW)).toMatchObject({ title: "Vendora AI couldn't check it", detail: "Vendora AI · Nov 15" });
  });
});

describe("Vendora AI's check", () => {
  const panel = (aiCheck: Listing["aiCheck"], reports: Report[] = []) => aiPanel({ aiCheck, reports }, NOW);
  it("has a whole panel only when it opened a flag", () => {
    expect(panel({ state: "checked", result: check() })).toMatchObject({ kind: "result", flagged: false, risk: "Risk 88", reason: "Counterfeit or fake", checked: "Nov 12, 10:00 AM with the cover photo", changed: null });
    expect(panel({ state: "checked", result: check() }, [flag()])).toMatchObject({ flagged: true });
    expect(panel({ state: "checked", result: check({ riskScore: null, label: null, withPhoto: false }) })).toMatchObject({ risk: "No score", reason: "Looks fine", checked: "Nov 12, 10:00 AM" });
  });
  it("says when the result is about older words, or there's none yet", () => {
    expect(panel({ state: "waiting", result: check() })).toMatchObject({ changed: "The listing changed since then; a new check is on its way." });
    expect(panel({ state: "outdated", result: check() })).toMatchObject({ changed: "The listing changed since then, and hasn't been checked again." });
    expect(panel({ state: "waiting", result: null })).toMatchObject({ kind: "none", title: "Vendora AI check · waiting" });
    expect(panel({ state: "not_checked", result: null })).toMatchObject({ kind: "none", title: "Vendora AI check · not checked yet" });
  });
});

describe("what a warning does", () => {
  it("says beforehand when it suspends the store", () => {
    expect(warnEffect(store())).toBe("GadgetHub Manila also gets a warning.");
    expect(warnEffect(store({ warningsIn90Days: 1 }))).toBe("It's a second warning within 90 days, so GadgetHub Manila is suspended for 7 days, starting now.");
    expect(warnEffect(store({ warningsIn90Days: 2 }))).toContain("It's warning number 3 within 90 days, so");
    expect(warnEffect(store({ warningsIn90Days: 1, status: "SUSPENDED" }))).toBe("GadgetHub Manila also gets a second warning within 90 days. It isn't live now, so that doesn't change.");
  });
  it("says afterwards when it did, and only for this decision", () => {
    const down = store({ status: "SUSPENDED", suspendedForWarningsUntil: "2026-11-24T07:00:00.000Z" });
    expect(suspendedNow(store(), down, NOW)).toBe(" GadgetHub Manila is suspended until Nov 24.");
    expect([suspendedNow(down, down, NOW), suspendedNow(store(), store(), NOW)]).toEqual(["", ""]);
  });
});
