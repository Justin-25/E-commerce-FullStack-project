import { describe, expect, it } from "vitest";
import { addressHelper, checkName, ratingText, storeFacts, storeLine, storesEmptyText, storeSlug, storesHref, storeStatus, suspensionText, type AdminStore } from "./storesState";

const at = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12).toISOString();
const now = new Date(2026, 10, 17, 15);
const store = (more: Partial<AdminStore> = {}): AdminStore => ({
  id: "s1",
  name: "Urban Threads PH",
  slug: "urban-threads-ph",
  logoUrl: null,
  status: "APPROVED",
  category: "Fashion",
  shipsFrom: "Pasig",
  approvedAt: at(2024, 3, 5),
  owner: { id: "u1", name: "Jon Cruz", email: "jon@example.com", status: "ACTIVE" },
  suspension: null,
  rating: { average: 4.2, count: 812 },
  followers: 3402,
  warnings: 0,
  products: 57,
  orders: 1284,
  payoutAccount: { method: "BANK", bankName: "BPI", last4: "2291", verified: true },
  previousAddresses: [{ slug: "urban-threads", until: at(2025, 6, 10) }],
  canSuspend: true,
  canReactivate: false,
  history: [],
  ...more
});

describe("the list", () => {
  it("opens on All, and keeps the rest in the address", () => {
    expect([storesHref({ tab: "all", q: "", page: 1 }), storesHref({ tab: "suspended", q: "glow lab", page: 3 })]).toEqual(["/admin/stores", "/admin/stores?tab=suspended&q=glow+lab&page=3"]);
  });
  it("says why a store is down", () => {
    const label = (cause: "ACCOUNT" | "ADMIN" | "WARNINGS" | null) => storeStatus({ status: "SUSPENDED", cause }).label;
    expect([storeStatus({ status: "APPROVED", cause: null }).label, label("ADMIN"), label("ACCOUNT"), label("WARNINGS"), label(null)]).toEqual(["Live", "Suspended by Support", "Down with the account", "Suspended for warnings", "Suspended by Support"]);
  });
  it("shows no 0.0 for a store nobody rated", () => {
    expect([ratingText({ average: 4.94, count: 12 }), ratingText({ average: 0, count: 0 })]).toEqual(["4.9 ★", "No ratings"]);
  });
  it("says what was searched", () => {
    expect(storesEmptyText({ tab: "live", q: "glow", page: 1 })).toEqual({ title: "No stores match “glow”", message: "Searched store names and addresses, and owners' names and emails, in Live. Applications are on Seller approvals." });
    expect(storesEmptyText({ tab: "suspended", q: "", page: 1 }).title).toBe("No suspended stores");
  });
});

describe("one store", () => {
  it("shows Figma's line and facts", () => {
    expect(storeLine(store())).toBe("Fashion · ships from Pasig · approved Mar 2024");
    expect(storeLine(store({ category: null, shipsFrom: null, approvedAt: null }))).toBe("");
    const { owner, numbers } = storeFacts(store());
    expect(owner.map((f) => f.value)).toEqual(["BPI •••• 2291 · verified", "urban-threads (until Jun 2025)"]);
    expect(numbers.map((f) => f.value)).toEqual(["57", "1,284", "4.2 ★ · 812 ratings · 3,402 followers", "None"]);
    const bare = storeFacts(store({ payoutAccount: null, previousAddresses: [], rating: { average: 0, count: 0 }, followers: 1, warnings: 2 }));
    expect(bare.owner.map((f) => f.value)).toEqual(["Not added", "None"]);
    expect(bare.numbers.map((f) => f.value)).toEqual(["57", "1,284", "No ratings yet · 1 follower", "2"]);
    expect(storeFacts(store({ payoutAccount: { method: "GCASH", bankName: null, last4: "4567", verified: false } })).owner[0]!.value).toBe("GCash •••• 4567 · being checked");
  });
  it("says why it's down, and how it comes back", () => {
    const down = (cause: "ACCOUNT" | "ADMIN" | "WARNINGS", more = {}) => suspensionText({ suspension: { at: at(2026, 11, 15), cause, reason: "Counterfeit listings.", until: null, ...more } }, now);
    expect(suspensionText({ suspension: null }, now)).toBeNull();
    expect(down("ADMIN")).toEqual({ title: "Suspended by Support on Nov 15", reason: "Counterfeit listings.", message: "Shoppers can't see it; the seller still ships orders already paid; payouts are paused." });
    expect(down("ACCOUNT")).toMatchObject({ title: "Down with its owner's account since Nov 15", reason: null });
    expect(down("ACCOUNT", { at: null })?.title).toBe("Down with its owner's account");
    expect(down("WARNINGS", { until: at(2026, 11, 22) })?.message).toContain("It's live again by itself on Nov 22.");
  });
});

describe("renaming", () => {
  it("makes the address the way the API does", () => {
    expect(["Hearth & Home", "  Café  Niño! ", "Urban Threads Manila", "—"].map(storeSlug)).toEqual(["hearth-home", "cafe-nino", "urban-threads-manila", ""]);
  });
  it("checks the name with the API's words", () => {
    const check = (name: string) => checkName(name, "Urban Threads PH");
    expect([check(" "), check("ab"), check("x".repeat(41)), check("Shop <3"), check("a - b"), check(" Urban Threads PH "), check("Urban Threads Manila")]).toEqual([
      "Use at least 3 characters",
      "Use at least 3 characters",
      "Use 40 characters or fewer",
      "Use letters, numbers, spaces and & ' . , -",
      undefined,
      "That's already the store's name.",
      undefined
    ]);
    expect(check("& '.")).toBe("Use letters, numbers, spaces and & ' . , -");
    expect(check("a..")).toBe("Use at least 3 letters or numbers");
  });
  it("shows the new address while typing", () => {
    const helper = (name: string) => addressHelper(name, "urban-threads-ph", "vendora.example");
    expect([helper("Urban Threads Manila"), helper("Urban-Threads PH"), helper("&")]).toEqual(["New address: vendora.example/stores/urban-threads-manila", "Same address: vendora.example/stores/urban-threads-ph", "The store's address is made from its name."]);
  });
});
