import { describe, expect, it } from "vitest";
import { adminChoices, ALL, auditHref, datesProblem, datesText, entryActor, entryDetail, filtered, manilaToday, parseAuditView, targetName, type AuditEntry } from "./auditState";

const ID = "0193b2c4-0000-7000-a000-000000000001";
const entry = (action: string, metadata: unknown = null, over: Partial<AuditEntry> = {}): AuditEntry => ({ id: "e1", at: "2026-11-17T01:41:00.000Z", action, summary: "…", actor: { id: ID, name: "Sam Support" }, target: null, ip: null, metadata, ...over });

describe("the filters in the address", () => {
  it("keeps the area, admin, record, dates and page", () => {
    const view = { area: "payouts", actor: ID, target: ID, from: "2026-11-01", to: "2026-11-27", page: 2 } as const;
    const href = auditHref(view);
    expect(href).toBe(`/admin/audit?area=payouts&actor=${ID}&target=${ID}&from=2026-11-01&to=2026-11-27&page=2`);
    expect(parseAuditView(new URLSearchParams(href.split("?")[1]))).toEqual(view);
    expect(auditHref(ALL)).toBe("/admin/audit");
    expect([filtered(ALL), filtered({ ...ALL, page: 3 }), filtered({ ...ALL, target: ID })]).toEqual([false, false, true]);
  });
  it("leaves out what the API wouldn't take", () => {
    expect(parseAuditView(new URLSearchParams("area=nope&actor=me&target=1&from=yesterday&to=2026-13-45&page=x"))).toEqual(ALL);
    expect(parseAuditView(new URLSearchParams("from=2026-11-27&to=2026-11-01"))).toEqual(ALL);
    expect(parseAuditView(new URLSearchParams("from=2026-11-27"))).toEqual({ ...ALL, from: "2026-11-27" });
  });
});

describe("the filter buttons", () => {
  const now = new Date("2026-11-17T07:00:00.000Z");
  it("dates", () => {
    expect([datesText("", "", now), datesText("2026-11-01", "2026-11-27", now), datesText("2026-11-01", "2026-11-01", now), datesText("2026-11-01", "", now), datesText("", "2025-11-27", now)]).toEqual([
      "All dates",
      "Nov 1 – Nov 27",
      "Nov 1",
      "From Nov 1",
      "Until Nov 27, 2025"
    ]);
    expect([datesProblem("2026-11-02", "2026-11-01"), datesProblem("2026-11-01", "2026-11-01"), datesProblem("2026-11-02", "")]).toEqual(["The start date is after the end date", undefined, undefined]);
    expect([manilaToday(new Date("2026-11-16T15:59:00.000Z")), manilaToday(new Date("2026-11-16T16:00:00.000Z"))]).toEqual(["2026-11-16", "2026-11-17"]);
  });
  it("admins, and someone who isn't one any more", () => {
    const admins = [{ id: "a1", name: "Fe Finance" }];
    expect(adminChoices(admins, "a1")).toEqual([{ value: "", label: "All admins" }, { value: "a1", label: "Fe Finance" }]);
    expect(adminChoices(admins, ID, [entry("store.approve")]).at(-1)).toEqual({ value: ID, label: "Sam Support" });
    expect(adminChoices(undefined, ID).at(-1)).toEqual({ value: ID, label: "One admin" });
  });
  it("one record, by name", () => {
    expect(targetName("s1", [entry("store.approve", null, { target: { type: "store", id: "s1", label: "Lumen Home Studio" } })])).toBe("Lumen Home Studio");
    expect(targetName("s1", undefined)).toBe("one record");
  });
});

describe("an entry's second line", () => {
  it.each([
    ["store.suspend", { reason: "Counterfeit listings reported by 3 buyers." }, "Counterfeit listings reported by 3 buyers."],
    ["store.suspend", { cause: "WARNINGS", until: "2026-11-24T04:00:00.000Z", warnings: 2 }, expect.stringMatching(/^Until Nov 24/)],
    ["payout.mark_paid", { transferReference: "GCASH 9012 3456 7890" }, "Transfer ref GCASH 9012 3456 7890"],
    ["payout.mark_failed", { reason: "The GCash account is closed" }, "The GCash account is closed"],
    ["refund.mark_sent", { via: "PAYMONGO_DASHBOARD", providerRefundId: "ref_abc123" }, "PayMongo refund ref_abc123"],
    ["refund.mark_sent", { via: "OTHER_TRANSFER", reference: "GCASH 55", note: "Sent to their new number" }, "Transfer ref GCASH 55 · Sent to their new number"],
    ["refund.retry", { attempt: 73, wasFailed: true }, "Try 73"],
    ["user.two_factor_reset_requested", { identityCheck: "Matched a selfie with the ID on file (video call)." }, "Matched a selfie with the ID on file (video call)."],
    ["user.suspend", { reason: "Payment fraud reports", storeSuspended: true }, "Payment fraud reports · their store too"],
    ["store.view_document", { type: "GOV_ID" }, "Government ID"],
    ["store.rename", { from: { name: "A" }, to: { name: "B", slug: "b-store" } }, "New address: /stores/b-store"],
    ["store.approve", { via: "command", note: null }, "A command on the server"],
    ["store.approve", { via: "admin", note: "Welcome!" }, "Welcome!"],
    ["admin.change_roles", { roles: ["SUPPORT", "FINANCE"], via: "command" }, "Support, Finance · A command on the server"],
    ["product.ai_flag", { riskScore: 91, reason: "COUNTERFEIT", declined: false }, "Counterfeit"],
    ["product.keep", { warned: true, warning: "Use your own photos." }, "Use your own photos."],
    ["product.remove", { reason: "This item is not allowed." }, "This item is not allowed."],
    ["store.view_tin", null, null],
    ["something.new", ["odd"], null]
  ])("%s", (action, metadata, detail) => {
    expect(entryDetail(entry(action, metadata))).toEqual(detail);
  });

  it("who did it", () => {
    expect(entryActor(entry("store.approve"))).toBe("Sam Support");
    expect(entryActor(entry("product.ai_flag", { riskScore: 90 }, { actor: null }))).toBe("Vendora AI");
    expect(entryActor(entry("store.reactivate", { via: "automatic" }, { actor: null }))).toBe("Automatic");
    expect(entryActor(entry("admin.create", { via: "command" }, { actor: null }))).toBeNull();
    expect(entryActor(entry("store.approve", null, { actor: null }))).toBeNull();
  });
});
