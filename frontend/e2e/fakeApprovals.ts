import type { Page } from "@playwright/test";
import { ADMIN_NAME, err, fakeAdmin, invalid, REAUTH } from "./fakeAdmin";
import { json } from "./fakeApi";
import { NOW } from "./fakeSellerOrders";

// Admin → Seller approvals for the end-to-end tests, answered like the API (backend admin/applications.service.ts):
// the queue (Waiting oldest first, the other tabs newest first; 20 a page; a search by store name or the owner's
// email; counts that ignore it), one application, "Show TIN" and document links (each look goes to the history), the
// three decisions (only while it's waiting: 409 not_pending; Approve needs "Confirm it's you"), and the payout
// accounts changed after approval (Verify names the account that was checked by its changedAt: 409 changed).

type Status = "PENDING" | "CHANGES_REQUESTED" | "REJECTED" | "APPROVED" | "SUSPENDED";
type History = { action: string; by: string; at: string; metadata: unknown };
export type FakeApplication = {
  storeId: string;
  name: string;
  business: boolean;
  category: string;
  shipsFrom: string;
  submittedAt: string;
  status: Status;
  description: string | null;
  owner: { name: string; email: string; joinedAt: string };
  legalName: string;
  registrationNo: string | null;
  tin: string;
  documents: { id: string; type: string; format: string; bytes: number; uploadedAt: string }[];
  payoutAccount: { method: string; bankName: string | null; accountName: string; last4: string };
  review: { by: string; at: string; note: string | null } | null;
  history: History[];
};
export type FakeChangedAccount = { storeId: string; store: { name: string; slug: string }; owner: { name: string; email: string }; method: "GCASH" | "BANK"; bankName: string | null; accountName: string; number: string; changedAt: string };

export const applicationId = (n: number) => `0193b2c4-0000-7000-a000-${String(n).padStart(12, "0")}`;
const ago = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000).toISOString();
const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const application = (n: number, name: string, submittedAt: string, more: Partial<FakeApplication> = {}): FakeApplication => ({
  storeId: applicationId(n),
  name,
  business: false,
  category: "Fashion",
  shipsFrom: "Pasig City",
  submittedAt,
  status: "PENDING",
  description: null,
  owner: { name: `Owner ${n}`, email: `owner${n}@example.com`, joinedAt: "2026-11-02T03:00:00.000Z" },
  legalName: `Owner ${n}`,
  registrationNo: null,
  tin: "123-456-789-000",
  documents: [{ id: applicationId(5000 + n), type: "GOV_ID", format: "jpg", bytes: 1_200_000, uploadedAt: "2026-11-14T02:00:00.000Z" }],
  payoutAccount: { method: "GCASH", bankName: null, accountName: `Owner ${n}`, last4: "4417" },
  review: null,
  history: [],
  ...more
});

/** Figma's queue: Lumen Home Studio first (submitted Nov 15, 12:40 PM). */
export const figmaApplications = (): FakeApplication[] => [
  application(1, "Lumen Home Studio", "2026-11-15T04:40:00.000Z", {
    business: true,
    category: "Home & Kitchen",
    shipsFrom: "Quezon City",
    description: "Warm lighting and small furniture for city homes.",
    owner: { name: "Rina dela Paz", email: "rina@lumenhome.example", joinedAt: "2026-11-02T03:00:00.000Z" },
    legalName: "Lumen Home Studio OPC",
    registrationNo: "2024110093",
    tin: "123-456-789-000",
    documents: [
      { id: applicationId(5001), type: "GOV_ID", format: "jpg", bytes: 1_200_000, uploadedAt: "2026-11-14T02:00:00.000Z" },
      { id: applicationId(5101), type: "SEC_CERT", format: "pdf", bytes: 840_000, uploadedAt: "2026-11-14T02:05:00.000Z" }
    ],
    payoutAccount: { method: "BANK", bankName: "BPI", accountName: "Lumen Home Studio OPC", last4: "2291" }
  }),
  application(2, "Kalye Kicks", ago(30)),
  application(3, "Mabuhay Snacks Co.", ago(25), { business: true, category: "Food & Grocery", registrationNo: "DTI-55120", documents: [] }),
  application(4, "TechPinoy Gadgets", ago(5), { business: true, category: "Electronics", registrationNo: "DTI-88231" }),
  application(5, "Anahaw Crafts", ago(2), { category: "Home & Kitchen" }),
  application(6, "Baguio Knits", ago(80), {
    status: "CHANGES_REQUESTED",
    review: { by: ADMIN_NAME, at: ago(48), note: "Please upload a clearer photo of your ID." },
    history: [{ action: "store.request_changes", by: ADMIN_NAME, at: ago(48), metadata: { note: "Please upload a clearer photo of your ID." } }]
  }),
  application(7, "Copy Kings", ago(200), { status: "REJECTED", review: { by: ADMIN_NAME, at: ago(150), note: "We couldn't verify this business." } }),
  application(8, "SoundCraft Audio", ago(900), { status: "APPROVED", category: "Electronics", review: { by: ADMIN_NAME, at: ago(800), note: null } })
];

const account = (n: number, name: string, owner: string, more: Partial<FakeChangedAccount>): FakeChangedAccount => ({
  storeId: applicationId(n),
  store: { name, slug: slug(name) },
  owner: { name: owner, email: `owner${n}@example.com` },
  method: "BANK",
  bankName: "BPI",
  accountName: owner,
  number: "1234567890",
  changedAt: ago(6),
  ...more
});
/** Figma's three changed accounts, the oldest change first (the API's order). */
export const figmaAccounts = (): FakeChangedAccount[] => [
  account(22, "Hearth & Home", "Mia Lopez", { bankName: "BDO Unibank", accountName: "Hearth and Home Trading", number: "0098770032", changedAt: "2026-11-15T03:00:00.000Z" }),
  account(21, "Glow Lab", "Bea Santos", { method: "GCASH", bankName: null, accountName: "Beatriz Santos", number: "09171234417", changedAt: "2026-11-16T05:30:00.000Z" }),
  account(20, "SoundCraft Audio", "Carlo Reyes", { accountName: "Carlo M. Reyes", number: "1234567890", changedAt: "2026-11-17T01:12:00.000Z" })
];

const TAB: Record<string, Status> = { pending: "PENDING", changes_requested: "CHANGES_REQUESTED", rejected: "REJECTED", approved: "APPROVED" };
const PAGE_SIZE = 20;

const checksFor = (a: FakeApplication) => {
  const types = new Set(a.documents.map((d) => d.type));
  return [
    { key: "store_details", label: "Store details", passed: true },
    { key: "business_details", label: a.business ? "Business name, DTI/SEC number and TIN" : "Legal name and TIN", passed: true },
    { key: "gov_id", label: "Government ID", passed: types.has("GOV_ID") },
    ...(a.business ? [{ key: "business_certificate", label: "DTI or SEC certificate", passed: types.has("DTI_CERT") || types.has("SEC_CERT") }] : []),
    { key: "payout_account", label: "Payout account", passed: true }
  ];
};
const full = (a: FakeApplication) => ({
  storeId: a.storeId,
  name: a.name,
  slug: slug(a.name),
  status: a.status,
  logoUrl: null,
  description: a.description,
  category: { slug: slug(a.category), name: a.category },
  shipsFrom: a.shipsFrom,
  submittedAt: a.submittedAt,
  approvedAt: a.status === "APPROVED" ? (a.review?.at ?? null) : null,
  owner: { id: applicationId(9000), ...a.owner, emailVerified: true, twoFactor: true },
  business: { type: a.business ? "REGISTERED_BUSINESS" : "INDIVIDUAL", legalName: a.legalName, registrationNo: a.registrationNo, tinMasked: "•••-•••-•••-000" },
  documents: a.documents.map((d) => ({ ...d, status: "PENDING" })),
  payoutAccount: { ...a.payoutAccount, verified: a.status === "APPROVED" },
  checks: checksFor(a),
  review: a.review,
  canReview: a.status === "PENDING",
  history: a.history
});

export async function fakeApprovals(page: Page, { applications = figmaApplications(), accounts = figmaAccounts(), ...admin }: { applications?: FakeApplication[]; accounts?: FakeChangedAccount[] } & Parameters<typeof fakeAdmin>[1] = {}) {
  const base = await fakeAdmin(page, admin);
  const s = Object.assign(base, {
    applications,
    accounts,
    /** The queue's questions: "pending", "rejected q=kalye", "pending page=2". */
    lists: [] as string[],
    /** What a decision sent: ["approve", "note"]. */
    decisions: [] as [string, string | null][],
    verified: [] as string[]
  });
  const find = (id: string | undefined) => s.applications.find((a) => a.storeId === id);
  const missing = err("NOT_FOUND", "This store doesn't exist.");
  const record = (a: FakeApplication, action: string, metadata: unknown = null) => (a.history = [{ action, by: ADMIN_NAME, at: NOW.toISOString(), metadata }, ...a.history]);
  const support = { role: "SUPPORT" } as const;

  await s.on("GET", /^\/applications$/, support, (r, { query }) => {
    const tab = query.get("tab") ?? "pending";
    const q = query.get("q") ?? "";
    const pageNo = Number(query.get("page") ?? "1");
    s.lists.push([tab, q && `q=${q}`, pageNo > 1 && `page=${pageNo}`].filter(Boolean).join(" "));
    const found = s.applications
      .filter((a) => a.status === TAB[tab] && (!q || `${a.name} ${a.owner.email}`.toLowerCase().includes(q.toLowerCase())))
      .sort((a, b) => (tab === "pending" ? a.submittedAt.localeCompare(b.submittedAt) : (b.review?.at ?? "").localeCompare(a.review?.at ?? "")));
    const count = (status: Status) => s.applications.filter((a) => a.status === status).length;
    return json(r, 200, {
      items: found.slice((pageNo - 1) * PAGE_SIZE, pageNo * PAGE_SIZE).map((a) => {
        const checks = checksFor(a);
        return {
          storeId: a.storeId,
          name: a.name,
          slug: slug(a.name),
          logoUrl: null,
          businessType: a.business ? "REGISTERED_BUSINESS" : "INDIVIDUAL",
          category: a.category,
          shipsFrom: a.shipsFrom,
          owner: { name: a.owner.name, email: a.owner.email },
          status: a.status,
          submittedAt: a.submittedAt,
          reviewedAt: a.review?.at ?? null,
          checks: { passed: checks.filter((c) => c.passed).length, total: checks.length }
        };
      }),
      counts: { pending: count("PENDING"), changesRequested: count("CHANGES_REQUESTED"), rejected: count("REJECTED"), approved: count("APPROVED") },
      page: pageNo,
      pageSize: PAGE_SIZE,
      totalItems: found.length,
      totalPages: Math.ceil(found.length / PAGE_SIZE)
    });
  });
  await s.on("GET", /^\/applications\/([^/]+)$/, support, (r, { params }) => {
    const a = find(params[0]);
    return a ? json(r, 200, { application: full(a) }) : json(r, 404, missing);
  });
  await s.on("POST", /^\/applications\/([^/]+)\/tin$/, support, (r, { params }) => {
    const a = find(params[0]);
    if (!a) return json(r, 404, missing);
    record(a, "store.view_tin");
    return json(r, 200, { tin: a.tin });
  });
  await s.on("POST", /^\/applications\/([^/]+)\/documents\/([^/]+)\/link$/, support, (r, { params }) => {
    const a = find(params[0]);
    const d = a?.documents.find((x) => x.id === params[1]);
    if (!a || !d) return json(r, 404, err("NOT_FOUND", "This document doesn't exist."));
    record(a, "store.view_document", { documentId: d.id, type: d.type });
    return json(r, 200, { url: `https://files.example/private/${d.type}.${d.format}`, expiresAt: new Date(NOW.getTime() + 300_000).toISOString() });
  });
  for (const [path, status, action, confirm] of [
    ["approve", "APPROVED", "store.approve", true],
    ["request-changes", "CHANGES_REQUESTED", "store.request_changes", false],
    ["reject", "REJECTED", "store.reject", false]
  ] as const) {
    await s.on("POST", new RegExp(`^/applications/([^/]+)/${path}$`), support, (r, { params, body }) => {
      const a = find(params[0]);
      if (!a) return json(r, 404, missing);
      const note = typeof body.note === "string" ? body.note.trim() : "";
      if (path !== "approve" && note.length < 10) return json(r, 400, invalid("note", "Tell the seller what to change (10 characters or more)"));
      if (a.status !== "PENDING") return json(r, 409, err("CONFLICT", "This application isn't waiting for review any more. Reload to see where it is.", { details: { reason: "not_pending" } }));
      if (confirm && !s.confirmed) return json(r, 403, REAUTH);
      s.decisions.push([path, note || null]);
      a.status = status;
      a.review = { by: ADMIN_NAME, at: NOW.toISOString(), note: note || null };
      record(a, action, note ? { note } : null);
      return json(r, 200, { application: full(a) });
    });
  }

  const waiting = () => ({
    items: s.accounts.map(({ number, ...a }) => ({ ...a, last4: number.slice(-4) }))
  });
  await s.on("GET", /^\/payout-accounts$/, support, (r) => json(r, 200, waiting()));
  await s.on("POST", /^\/payout-accounts\/([^/]+)\/number$/, support, (r, { params }) => {
    const a = s.accounts.find((x) => x.storeId === params[0]);
    return a ? json(r, 200, { accountNumber: a.number }) : json(r, 404, err("NOT_FOUND", "This store has no payout account."));
  });
  await s.on("POST", /^\/payout-accounts\/([^/]+)\/verify$/, support, (r, { params, body }) => {
    const a = s.accounts.find((x) => x.storeId === params[0]);
    if (!a) return json(r, 409, err("CONFLICT", "This payout account is already verified.", { details: { reason: "already_verified" } }));
    if (a.changedAt !== body.changedAt) return json(r, 409, err("CONFLICT", "The seller changed this payout account after you opened it. Check the new one first.", { details: { reason: "changed" } }));
    if (!s.confirmed) return json(r, 403, REAUTH);
    s.accounts = s.accounts.filter((x) => x !== a);
    s.verified.push(a.storeId);
    return json(r, 200, waiting());
  });
  return s;
}
