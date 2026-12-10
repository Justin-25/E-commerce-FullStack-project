import { describe, expect, it } from "vitest";
import {
  BANKS,
  checkDetails,
  checkPayout,
  checkVerification,
  documentRows,
  documentsMissing,
  firstOpenStep,
  nextStep,
  payoutSummary,
  previousStep,
  stepFrom,
  viewOf,
  type Onboarding,
  type SellerStore,
  type StoreDocument
} from "./onboardingState";

const store = (more: Partial<SellerStore> = {}): SellerStore => ({
  id: "s1",
  name: "SoundCraft Audio",
  slug: "soundcraft-audio",
  status: "DRAFT",
  category: { slug: "electronics", name: "Electronics" },
  description: null,
  shipsFrom: "Quezon City",
  logoUrl: null,
  submittedAt: null,
  approvedAt: null,
  verification: { businessType: "INDIVIDUAL", legalName: null, registrationNo: null, tinLast3: null },
  documents: [],
  payoutAccount: null,
  review: null,
  suspension: null,
  ...more
});
const state = (s: SellerStore | null, steps: Partial<Onboarding["steps"]> = {}, twoFactorEnabled = true): Onboarding => ({
  twoFactorEnabled,
  store: s,
  steps: { storeDetails: s !== null, verification: false, payoutAccount: false, ...steps },
  missing: [],
  canSubmit: false
});
const doc = (type: StoreDocument["type"]): StoreDocument => ({ id: type, type, format: "pdf", bytes: 1, status: "PENDING", createdAt: "2026-12-10T00:00:00.000Z" });

describe("which step opens", () => {
  it("is the first step that isn't done, and Review once all three are", () => {
    expect(firstOpenStep(state(null))).toBe("details");
    expect(firstOpenStep(state(store()))).toBe("verification");
    expect(firstOpenStep(state(store(), { verification: true }))).toBe("payout");
    expect(firstOpenStep(state(store(), { verification: true, payoutAccount: true }))).toBe("review");
  });
  it("follows the address, except steps that need the store before it exists", () => {
    expect(stepFrom("payout", state(store()))).toBe("payout");
    expect(stepFrom("details", state(store(), { verification: true }))).toBe("details");
    expect(stepFrom("payout", state(null))).toBe("details");
    expect(stepFrom("nonsense", state(store()))).toBe("verification");
    expect(stepFrom(null, state(store()))).toBe("verification");
  });
  it("moves on and back, never past the ends", () => {
    expect(nextStep("details")).toBe("verification");
    expect(nextStep("review")).toBe("review");
    expect(previousStep("payout")).toBe("verification");
    expect(previousStep("details")).toBe("details");
  });
});

describe("what the page shows", () => {
  it("asks for two-step first, then the steps while the store is a draft or changes were asked for", () => {
    expect(viewOf(state(null, {}, false), "CUSTOMER")).toBe("two_factor");
    expect(viewOf(state(null), "CUSTOMER")).toBe("steps");
    expect(viewOf(state(store({ status: "CHANGES_REQUESTED" })), "SELLER")).toBe("steps");
  });
  it("says where a submitted store stands, and turns admins away", () => {
    expect(viewOf(state(store({ status: "PENDING" })), "SELLER")).toBe("pending");
    expect(viewOf(state(store({ status: "APPROVED" })), "SELLER")).toBe("approved");
    expect(viewOf(state(store({ status: "REJECTED" })), "CUSTOMER")).toBe("rejected");
    expect(viewOf(state(store({ status: "SUSPENDED" })), "SELLER")).toBe("suspended");
    expect(viewOf(state(null), "ADMIN")).toBe("admin");
  });
});

describe("documents", () => {
  it("individuals: a government ID, and BIR 2303 if they have it", () => {
    expect(documentRows(false).map((r) => r.type)).toEqual(["GOV_ID", "BIR_2303"]);
    expect(documentsMissing(false, [])).toBe("Upload a government ID");
    expect(documentsMissing(false, [doc("GOV_ID")])).toBeUndefined();
  });
  it("registered businesses: also the DTI or the SEC certificate", () => {
    expect(documentRows(true).map((r) => r.type)).toEqual(["GOV_ID", "DTI_CERT", "SEC_CERT", "BIR_2303"]);
    expect(documentsMissing(true, [doc("GOV_ID")])).toBe("Upload your DTI or SEC certificate");
    expect(documentsMissing(true, [doc("GOV_ID"), doc("SEC_CERT")])).toBeUndefined();
    expect(documentsMissing(true, [doc("GOV_ID"), doc("BIR_2303")])).toBe("Upload your DTI or SEC certificate");
  });
});

describe("the forms' own checks use the API's rules and words", () => {
  it("store details", () => {
    expect(checkDetails({ name: "", category: "", description: "", shipsFrom: "" })).toEqual({
      name: "Enter your store name",
      category: "Choose what your store sells",
      shipsFrom: "Enter the city you ship from"
    });
    expect(checkDetails({ name: "Ab", category: "x", description: "", shipsFrom: "Q" })).toEqual({ name: "Use at least 3 characters", shipsFrom: "Use at least 2 characters" });
    expect(checkDetails({ name: "Sound*Craft", category: "x", description: "", shipsFrom: "QC" }).name).toBe("Use letters, numbers, spaces and & ' . , -");
    expect(checkDetails({ name: "A & B", category: "x", description: "", shipsFrom: "QC" }).name).toBe("Use at least 3 letters or numbers");
    expect(checkDetails({ name: "Ñanay's Kakanin", category: "x", description: "d".repeat(1000), shipsFrom: "QC" })).toEqual({});
    expect(checkDetails({ name: "Shop", category: "x", description: "d".repeat(1001), shipsFrom: "QC" }).description).toBe("Use 1,000 characters or fewer");
  });
  it("business verification: the TIN in any common format; asked again to change a saved step", () => {
    const individual = { businessType: "INDIVIDUAL" as const, legalName: "Maria Santos", registrationNo: "", tin: "123-456-789-000" };
    expect(checkVerification(individual, { tinSaved: false })).toEqual({});
    expect(checkVerification({ ...individual, tin: "123 456 789" }, { tinSaved: false })).toEqual({});
    expect(checkVerification({ ...individual, tin: "1234" }, { tinSaved: false }).tin).toBe("Enter your 9- to 14-digit TIN, like 123-456-789-000");
    expect(checkVerification({ ...individual, tin: "" }, { tinSaved: false }).tin).toBe("Enter your TIN");
    expect(checkVerification({ ...individual, tin: "" }, { tinSaved: true }).tin).toBe("Enter your TIN again to save these changes");
    const business = { ...individual, businessType: "REGISTERED_BUSINESS" as const };
    expect(checkVerification(business, { tinSaved: false }).registrationNo).toBe("Enter the DTI or SEC registration number");
    expect(checkVerification({ ...business, registrationNo: "dti-3810-2219" }, { tinSaved: false })).toEqual({});
  });
  it("payout account: a Philippine mobile number for GCash, 10 to 16 digits at a listed bank", () => {
    const gcash = { method: "GCASH" as const, bankName: "", accountName: "Maria Santos", accountNumber: "0917 123 4567" };
    expect(checkPayout(gcash)).toEqual({});
    expect(checkPayout({ ...gcash, accountNumber: "+63 917 123 4567" })).toEqual({});
    expect(checkPayout({ ...gcash, accountNumber: "0817 123 4567" }).accountNumber).toBe("Enter a mobile number like 0917 123 4567");
    const bank = { method: "BANK" as const, bankName: "BPI", accountName: "Maria Santos", accountNumber: "0012-3456-7890" };
    expect(checkPayout(bank)).toEqual({});
    expect(checkPayout({ ...bank, bankName: "", accountNumber: "123" })).toEqual({ bankName: "Choose your bank", accountNumber: "Enter the 10- to 16-digit account number" });
    expect(BANKS).toHaveLength(13);
  });
  it("shows a saved account by its last 4 digits only", () => {
    expect(payoutSummary({ method: "GCASH", bankName: null, accountName: "M", last4: "4567", verifiedAt: null })).toBe("GCash •••• 4567");
    expect(payoutSummary({ method: "BANK", bankName: "BDO Unibank", accountName: "M", last4: "7890", verifiedAt: null })).toBe("BDO Unibank •••• 7890");
  });
});
