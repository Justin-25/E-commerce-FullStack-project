import type { components, paths } from "@/api/schema";
import { normalizePhone } from "@/pages/account/addresses/addressUtils";

// "Open your store" (/seller/onboarding): what the page shows for each answer of GET /seller/store, and the forms'
// own checks. Pure helpers, unit-tested in onboardingState.test.ts. The API checks everything again.

export type Onboarding = components["schemas"]["SellerOnboarding"];
export type SellerStore = NonNullable<Onboarding["store"]>;
export type StoreDocument = SellerStore["documents"][number];
export type DocumentType = StoreDocument["type"];
export type MissingItem = Onboarding["missing"][number];
type Role = components["schemas"]["User"]["role"];

export type StepId = "details" | "verification" | "payout" | "review";
/** Figma's steps panel. Step 4 is "Review and submit" (decided 2026-12-10): products come after submitting. */
export const STEPS: { id: StepId; title: string; sub: string }[] = [
  { id: "details", title: "Store details", sub: "Name, logo, category" },
  { id: "verification", title: "Business verification", sub: "ID, DTI/SEC, TIN" },
  { id: "payout", title: "Payout account", sub: "Bank or GCash" },
  { id: "review", title: "Review and submit", sub: "We reply in 1–2 days" }
];

export function stepDone(id: StepId, o: Onboarding): boolean {
  if (id === "details") return o.steps.storeDetails;
  if (id === "verification") return o.steps.verification;
  if (id === "payout") return o.steps.payoutAccount;
  return false;
}

/** Where someone coming back starts: the first step that isn't done (all done: Review and submit). */
export function firstOpenStep(o: Onboarding): StepId {
  return STEPS.find((s) => !stepDone(s.id, o))?.id ?? "review";
}

/** The step in the address (?step=payout), when it can be opened: every step but the first needs the store saved. */
export function stepFrom(param: string | null, o: Onboarding): StepId {
  const asked = STEPS.find((s) => s.id === param)?.id;
  if (!asked) return firstOpenStep(o);
  return asked === "details" || o.store ? asked : "details";
}

export const nextStep = (id: StepId): StepId => STEPS[Math.min(STEPS.findIndex((s) => s.id === id) + 1, STEPS.length - 1)]!.id;
export const previousStep = (id: StepId): StepId => STEPS[Math.max(STEPS.findIndex((s) => s.id === id) - 1, 0)]!.id;
export const stepNumber = (id: StepId) => STEPS.findIndex((s) => s.id === id) + 1;

export type View = "admin" | "two_factor" | "steps" | "pending" | "approved" | "rejected" | "suspended";
/** What the page shows: the steps while the store is a draft (or changes were asked for), else where it stands. */
export function viewOf(o: Onboarding, role: Role): View {
  if (role === "ADMIN") return "admin";
  const status = o.store?.status;
  if (status === "PENDING") return "pending";
  if (status === "APPROVED") return "approved";
  if (status === "REJECTED") return "rejected";
  if (status === "SUSPENDED") return "suspended";
  return o.twoFactorEnabled ? "steps" : "two_factor";
}

/** What's still missing before "Submit for review", in words, and the step that fixes it. */
export const MISSING: Record<MissingItem, { text: string; step: StepId }> = {
  two_factor: { text: "Turn on two-step verification", step: "details" },
  store_details: { text: "Add your store's category and the city you ship from", step: "details" },
  verification: { text: "Add your legal name and TIN", step: "verification" },
  gov_id: { text: "Upload a government ID", step: "verification" },
  business_certificate: { text: "Upload your DTI or SEC certificate", step: "verification" },
  payout_account: { text: "Add a payout account", step: "payout" }
};

// ---- documents -----------------------------------------------------------------------------------------------------

export const DOCUMENT_NAMES: Record<DocumentType, string> = {
  GOV_ID: "Government ID",
  DTI_CERT: "DTI certificate",
  SEC_CERT: "SEC certificate",
  BIR_2303: "BIR Form 2303",
  SELFIE: "Selfie with ID"
};
export type UploadableDocument = Exclude<DocumentType, "SELFIE">;
export type DocumentRow = { type: UploadableDocument; title: string; sub: string };

/**
 * One row per document (decided 2026-12-10): the API needs each file's type, and it keeps no file names. A registered
 * business needs the DTI or the SEC certificate (whichever it has); BIR Form 2303 is optional for everyone.
 */
export function documentRows(business: boolean): DocumentRow[] {
  return [
    { type: "GOV_ID", title: "Government ID", sub: business ? "Of the owner or an authorized representative" : "Driver's license, passport, UMID or another valid ID" },
    ...(business
      ? ([
          { type: "DTI_CERT", title: "DTI certificate", sub: "For sole proprietorships" },
          { type: "SEC_CERT", title: "SEC certificate", sub: "For corporations and partnerships" }
        ] satisfies DocumentRow[])
      : []),
    { type: "BIR_2303", title: "BIR Form 2303", sub: "Certificate of Registration · optional" }
  ];
}

/** The API allows 10 documents per store. */
export const MAX_DOCUMENTS = 10;

// ---- payout account ------------------------------------------------------------------------------------------------

type PayoutBody = paths["/api/v1/seller/store/payout-account"]["put"]["requestBody"]["content"]["application/json"];
export type BankName = Extract<PayoutBody, { method: "BANK" }>["bankName"];
/** The banks the API accepts (its list; `satisfies` makes a bank added there a compile error here until it's listed). */
const BANK_SET = {
  "BDO Unibank": true,
  BPI: true,
  "China Bank": true,
  "EastWest Bank": true,
  "GoTyme Bank": true,
  Landbank: true,
  "Maya Bank": true,
  Metrobank: true,
  PNB: true,
  PSBank: true,
  RCBC: true,
  "Security Bank": true,
  UnionBank: true
} satisfies Record<BankName, true>;
export const BANKS = Object.keys(BANK_SET) as BankName[];

export type PayoutAccount = NonNullable<SellerStore["payoutAccount"]>;
/** "GCash •••• 4567", "BDO Unibank •••• 4567": only the last 4 digits ever come back. */
export const payoutSummary = (a: Pick<PayoutAccount, "method" | "bankName" | "last4">) => `${a.method === "GCASH" ? "GCash" : (a.bankName ?? "Bank")} •••• ${a.last4}`;

// ---- the forms' own checks (the API's rules and words, so most mistakes show before sending) --------------------------

export type Errors<K extends string> = Partial<Record<K, string>>;
const length = (v: string, min: number, max: number, empty: string) => {
  const t = v.trim();
  if (!t) return empty;
  if (t.length < min) return `Use at least ${min} characters`;
  if (t.length > max) return `Use ${max} characters or fewer`;
  return undefined;
};
const clean = (errors: Record<string, string | undefined>) => Object.fromEntries(Object.entries(errors).filter(([, v]) => v)) as Record<string, string>;

export type DetailsForm = { name: string; category: string; description: string; shipsFrom: string };
export type DetailsField = keyof DetailsForm;
export function checkDetails(f: DetailsForm): Errors<DetailsField> {
  const name = f.name.trim();
  return clean({
    name:
      length(f.name, 3, 40, "Enter your store name") ??
      (/^[\p{L}\p{N}][\p{L}\p{N} &'.,-]*$/u.test(name) ? undefined : "Use letters, numbers, spaces and & ' . , -") ??
      ((name.match(/[\p{L}\p{N}]/gu)?.length ?? 0) >= 3 ? undefined : "Use at least 3 letters or numbers"),
    category: f.category ? undefined : "Choose what your store sells",
    description: f.description.trim().length > 1000 ? "Use 1,000 characters or fewer" : undefined,
    shipsFrom: length(f.shipsFrom, 2, 100, "Enter the city you ship from")
  });
}

export type BusinessType = SellerStore["verification"]["businessType"];
export type VerificationForm = { businessType: BusinessType; legalName: string; registrationNo: string; tin: string };
export type VerificationField = keyof VerificationForm | "documents";
/** 9 digits, plus a 3- or 5-digit branch code ("123-456-789-000"). */
export const tinDigits = (tin: string) => tin.replace(/[\s-]/g, "");
export function checkVerification(f: VerificationForm, { tinSaved }: { tinSaved: boolean }): Errors<VerificationField> {
  const business = f.businessType === "REGISTERED_BUSINESS";
  const tin = tinDigits(f.tin);
  return clean({
    legalName: length(f.legalName, 2, 150, business ? "Enter the registered business name" : "Enter your full name as on your ID"),
    registrationNo: !business
      ? undefined
      : /^[A-Z0-9][A-Z0-9 -]{3,48}[A-Z0-9]$/.test(f.registrationNo.trim().toUpperCase())
        ? undefined
        : "Enter the DTI or SEC registration number",
    tin: !tin
      ? tinSaved
        ? "Enter your TIN again to save these changes"
        : "Enter your TIN"
      : /^(\d{9}|\d{12}|\d{14})$/.test(tin)
        ? undefined
        : "Enter your 9- to 14-digit TIN, like 123-456-789-000"
  });
}

/** The documents this business still needs (the API's `missing`, for the choice on screen before it's saved). */
export function documentsMissing(business: boolean, documents: StoreDocument[]): string | undefined {
  const has = (t: DocumentType) => documents.some((d) => d.type === t);
  if (!has("GOV_ID")) return "Upload a government ID";
  if (business && !has("DTI_CERT") && !has("SEC_CERT")) return "Upload your DTI or SEC certificate";
  return undefined;
}

export type PayoutMethod = PayoutAccount["method"];
export type PayoutForm = { method: PayoutMethod; bankName: string; accountName: string; accountNumber: string };
export type PayoutField = keyof PayoutForm;
export function checkPayout(f: PayoutForm): Errors<PayoutField> {
  const gcash = f.method === "GCASH";
  const digits = f.accountNumber.replace(/[\s-]/g, "");
  return clean({
    bankName: gcash || BANKS.includes(f.bankName as BankName) ? undefined : "Choose your bank",
    accountName: length(f.accountName, 2, 100, "Enter the account name"),
    accountNumber: gcash
      ? !f.accountNumber.trim()
        ? "Enter your GCash number"
        : normalizePhone(f.accountNumber)
          ? undefined
          : "Enter a mobile number like 0917 123 4567"
      : !digits
        ? "Enter the account number"
        : /^\d{10,16}$/.test(digits)
          ? undefined
          : "Enter the 10- to 16-digit account number"
  });
}
