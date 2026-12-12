import { describe, expect, it } from "vitest";
import { accountText, approvalsHref, checkNote, checksBadge, decidedText, documentDetail, documentName, emptyText, facts, fileSize, historyLook, parseView, tabCount, waitingText, type Application } from "./approvalsState";

const app = (over: Partial<Application> = {}): Application => ({
  storeId: "s1",
  name: "Lumen Home Studio",
  slug: "lumen",
  status: "PENDING",
  logoUrl: null,
  description: null,
  category: { slug: "home", name: "Home & Kitchen" },
  shipsFrom: "Quezon City",
  submittedAt: "2026-11-15T04:40:00.000Z",
  approvedAt: null,
  owner: { id: "u1", name: "Rina dela Paz", email: "rina@example.com", emailVerified: true, twoFactor: true, joinedAt: "2026-11-02T03:00:00.000Z" },
  business: { type: "REGISTERED_BUSINESS", legalName: "Lumen OPC", registrationNo: "2024110093", tinMasked: "•••-•••-•••-000" },
  documents: [{ id: "d1", type: "SEC_CERT", format: "pdf", bytes: 840_000, status: "PENDING", uploadedAt: "2026-11-14T02:00:00.000Z" }],
  payoutAccount: { method: "BANK", bankName: "BPI", accountName: "Lumen OPC", last4: "2291", verified: false },
  checks: [],
  review: null,
  canReview: true,
  history: [],
  ...over
});

describe("the address", () => {
  it("keeps the tab, search, page and application; anything unknown is the default", () => {
    const view = { tab: "rejected", q: "kalye & co", page: 2 } as const;
    expect(approvalsHref(view)).toBe("/admin/approvals?tab=rejected&q=kalye+%26+co&page=2");
    expect(approvalsHref(view, "s1")).toBe("/admin/approvals/s1?tab=rejected&q=kalye+%26+co&page=2");
    expect(approvalsHref({ tab: "pending", q: "", page: 1 })).toBe("/admin/approvals");
    expect(parseView(new URLSearchParams("tab=rejected&q=kalye+%26+co&page=2"))).toEqual(view);
    expect(parseView(new URLSearchParams("tab=nope&page=-3"))).toEqual({ tab: "pending", q: "", page: 1 });
    expect(parseView(new URLSearchParams("page=999")).page).toBe(50);
    expect(parseView(new URLSearchParams(`q=${"x".repeat(300)}`)).q).toHaveLength(100);
  });

  it("the tabs count what's in them, once it's known", () => {
    const counts = { pending: 12, changesRequested: 3, rejected: 4, approved: 1186 };
    expect([tabCount("pending", counts, 3), tabCount("changes_requested", counts, 3), tabCount("approved", counts, 3), tabCount("payout_accounts", counts, 3)]).toEqual([" (12)", " (3)", " (1,186)", " (3)"]);
    expect([tabCount("pending", undefined, 0), tabCount("payout_accounts", undefined, 0), tabCount("payout_accounts", counts, undefined)]).toEqual([undefined, " (0)", undefined]);
    expect([waitingText(12, false), waitingText(3, true), waitingText(0, false), waitingText(undefined, true)]).toEqual(["12 waiting", "3 to check", null, null]);
  });
});

describe("an application", () => {
  it("names the register by the certificate that was uploaded", () => {
    const labels = (a: Application) => facts(a).business.map((f) => f.label);
    expect(labels(app())).toEqual(["Registered name", "SEC registration"]);
    expect(labels(app({ documents: [{ ...app().documents[0]!, type: "DTI_CERT" }] }))).toEqual(["Registered name", "DTI registration"]);
    expect(labels(app({ documents: [] }))).toEqual(["Registered name", "DTI/SEC registration"]);
    expect(labels(app({ business: { type: "INDIVIDUAL", legalName: "Rina", registrationNo: null, tinMasked: null } }))).toEqual(["Legal name"]);
  });

  it("says who owns it and where the money goes", () => {
    expect(facts(app()).owner.map((f) => f.value)).toEqual(["Rina dela Paz", "rina@example.com · verified", "Two-step on · joined Nov 2, 2026", "BPI •••• 2291 · Lumen OPC"]);
    expect(facts(app({ payoutAccount: null })).owner.at(-1)?.value).toBe("Not added");
    expect(accountText({ method: "GCASH", bankName: null, last4: "4417" })).toBe("GCash •••• 4417");
  });

  it("describes documents and checks", () => {
    expect([documentName("GOV_ID"), documentName("SOMETHING")]).toEqual(["Government ID", "Document"]);
    expect(documentDetail(app().documents[0]!)).toMatch(/^PDF · 840 KB · uploaded Nov 14/);
    expect(documentDetail({ ...app().documents[0]!, format: null, bytes: null })).toMatch(/^uploaded Nov 14/);
    expect([fileSize(1_200_000), fileSize(999), fileSize(12)]).toEqual(["1.2 MB", "1 KB", "1 KB"]);
    expect([checksBadge(5, 5), checksBadge(3, 5)]).toEqual([{ label: "5 of 5", variant: "success" }, { label: "3 of 5", variant: "warning" }]);
  });

  it("says what was decided, by whom (a script on the server has no name)", () => {
    const review = { by: "Ops Admin", at: "2026-11-16T03:00:00.000Z", note: null };
    expect(decidedText(app())).toBeNull();
    expect(decidedText(app({ status: "REJECTED", review }))).toMatch(/^Rejected by Ops Admin on Nov 16.*\. This is final\.$/);
    expect(decidedText(app({ status: "CHANGES_REQUESTED", review }))).toMatch(/comes back to Waiting once the seller submits again/);
    expect(decidedText(app({ status: "APPROVED", review: { ...review, by: null } }))).toMatch(/^Approved on Nov 16.*\. The store is open\.$/);
    expect(decidedText(app({ status: "APPROVED", approvedAt: null }))).toBe("Approved. The store is open.");
    expect(decidedText(app({ status: "SUSPENDED", review }))).toMatch(/and suspended since\.$/);
  });
});

it("the note: 10 characters to ask for changes or reject, optional to approve, 1,000 at most", () => {
  expect(checkNote("", false)).toBeUndefined();
  expect(checkNote("  too short  ", true)).toBe("Tell the seller why (10 characters or more)");
  expect(checkNote("long enough", true)).toBeUndefined();
  expect(checkNote("x".repeat(1001), false)).toBe("Use 1,000 characters or fewer");
});

it("history says what happened in words, with the note; an unknown action by its own name", () => {
  const h = (action: string, metadata: unknown = null) => historyLook({ action, by: "Ops Admin", at: "2026-11-17T07:00:00.000Z", metadata });
  expect(h("store.view_document", { documentId: "d1", type: "GOV_ID" }).title).toBe("Opened Government ID");
  expect(h("store.view_document").title).toBe("Opened Document");
  expect(h("store.reject", { note: "No papers" })).toMatchObject({ title: "Rejected the application", note: "No papers" });
  expect(h("store.suspend", { reason: "Fake goods" })).toMatchObject({ title: "Suspended the store", note: "Fake goods" });
  expect(h("store.something_new", "odd")).toMatchObject({ title: "something new", note: null });
});

it("an empty list says why", () => {
  expect(emptyText({ tab: "pending", q: "", page: 1 }).title).toBe("No one is waiting");
  expect(emptyText({ tab: "rejected", q: "kalye", page: 1 })).toEqual({ title: "No applications match “kalye”", message: "Searched store names and owner emails in Rejected." });
});
