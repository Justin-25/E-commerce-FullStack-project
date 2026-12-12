import type { components, paths } from "@/api/schema";
import type { IconName } from "@/components/icons/Icon";
import type { BadgeVariant } from "@/components/ui/Badge";
import { formatDate, formatDay } from "@/lib/time";
import { DOCUMENT_NAMES, payoutSummary, type DocumentType } from "@/pages/seller/onboarding/onboardingState";

// Admin → Seller approvals (/admin/approvals): what the pages show for each answer of the API, and the address they
// live at. Pure helpers, unit-tested in approvalsState.test.ts.

export type ApplicationList = components["schemas"]["ApplicationList"];
export type ApplicationRow = ApplicationList["items"][number];
export type Application = components["schemas"]["Application"];
export type AccountToCheck = paths["/api/v1/admin/payout-accounts"]["get"]["responses"]["200"]["content"]["application/json"]["items"][number];

/** The API's tabs, and "Payout account changes", which is a list of its own. */
export const APPLICATION_TABS = ["pending", "changes_requested", "rejected", "approved"] as const;
export type ApplicationTab = (typeof APPLICATION_TABS)[number];
export type ApprovalsTab = ApplicationTab | "payout_accounts";
export const TABS: readonly ApprovalsTab[] = [...APPLICATION_TABS, "payout_accounts"];
export const TAB_LABEL: Record<ApprovalsTab, string> = {
  pending: "Waiting",
  changes_requested: "Changes requested",
  rejected: "Rejected",
  approved: "Approved",
  payout_accounts: "Payout account changes"
};
export const isApplicationTab = (tab: ApprovalsTab): tab is ApplicationTab => tab !== "payout_accounts";

export type ApprovalsView = { tab: ApprovalsTab; q: string; page: number };
/** The API's limits: 100 characters, 50 pages. */
const MAX_Q = 100;
const MAX_PAGE = 50;

/** ?tab=rejected&q=kalye&page=2; anything unknown is the default (Waiting, no search, page 1). */
export function parseView(params: URLSearchParams): ApprovalsView {
  const tab = params.get("tab") ?? "";
  const page = Number(params.get("page"));
  return {
    tab: (TABS as readonly string[]).includes(tab) ? (tab as ApprovalsTab) : "pending",
    q: (params.get("q") ?? "").trim().slice(0, MAX_Q),
    page: Number.isInteger(page) && page >= 1 ? Math.min(page, MAX_PAGE) : 1
  };
}

/** The list, or one application beside it: the tab, search and page stay in the address (defaults left out). */
export function approvalsHref(view: ApprovalsView, storeId?: string): string {
  const params = new URLSearchParams();
  if (view.tab !== "pending") params.set("tab", view.tab);
  if (view.q) params.set("q", view.q);
  if (view.page > 1) params.set("page", String(view.page));
  const query = params.toString();
  return `/admin/approvals${storeId ? `/${storeId}` : ""}${query ? `?${query}` : ""}`;
}

const count = new Intl.NumberFormat("en-US");

/** Figma "Waiting (12)"; nothing until the numbers are in. */
export function tabCount(tab: ApprovalsTab, counts: ApplicationList["counts"] | undefined, accounts: number | undefined): string | undefined {
  const n = tab === "payout_accounts" ? accounts : counts && { pending: counts.pending, changes_requested: counts.changesRequested, rejected: counts.rejected, approved: counts.approved }[tab];
  return n === undefined ? undefined : ` (${count.format(n)})`;
}

/** The badge in the top bar: "12 waiting", "3 to check"; none when nothing waits. */
export const waitingText = (n: number | undefined, accounts: boolean) => (n ? `${count.format(n)} ${accounts ? "to check" : "waiting"}` : null);

// --- an application ---

export const businessText = (type: Application["business"]["type"]) => (type === "REGISTERED_BUSINESS" ? "Registered business" : "Individual seller");

/** Figma "5 of 5": green when everything the application needs is there. */
export const checksBadge = (passed: number, total: number): { label: string; variant: BadgeVariant } => ({ label: `${passed} of ${total}`, variant: passed === total ? "success" : "warning" });

export function applicationStatus(status: Application["status"]): { label: string; variant: BadgeVariant } {
  switch (status) {
    case "PENDING":
      return { label: "Waiting", variant: "neutral" };
    case "CHANGES_REQUESTED":
      return { label: "Changes requested", variant: "warning" };
    case "REJECTED":
      return { label: "Rejected", variant: "danger" };
    case "APPROVED":
      return { label: "Approved", variant: "success" };
    case "SUSPENDED":
      return { label: "Suspended", variant: "danger" };
  }
}

/** What an application that isn't waiting says instead of the buttons. */
export function decidedText(a: Pick<Application, "status" | "review" | "approvedAt">): string | null {
  const when = a.review ? ` on ${formatDay(a.review.at)}` : a.approvedAt ? ` on ${formatDay(a.approvedAt)}` : "";
  const by = a.review?.by ? ` by ${a.review.by}` : "";
  switch (a.status) {
    case "PENDING":
      return null;
    case "CHANGES_REQUESTED":
      return `Changes were requested${by}${when}. It comes back to Waiting once the seller submits again.`;
    case "REJECTED":
      return `Rejected${by}${when}. This is final.`;
    case "APPROVED":
      return `Approved${by}${when}. The store is open.`;
    case "SUSPENDED":
      return `Approved${by}${when}, and suspended since.`;
  }
}

const oneDecimal = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
/** "1.2 MB", "840 KB" (Figma). */
export const fileSize = (bytes: number) => (bytes >= 1_000_000 ? `${oneDecimal.format(bytes / 1_000_000)} MB` : `${Math.max(1, Math.round(bytes / 1000))} KB`);

export const documentName = (type: string) => DOCUMENT_NAMES[type as DocumentType] ?? "Document";

/** Figma "JPG · 1.2 MB · uploaded Nov 14". */
export const documentDetail = (d: Application["documents"][number]) => [d.format?.toUpperCase(), d.bytes === null ? null : fileSize(d.bytes), `uploaded ${formatDay(d.uploadedAt)}`].filter(Boolean).join(" · ");

type Fact = { label: string; value: string };
/** Figma's two columns of facts (the TIN, with its "Show TIN" button, is the page's own row under the first). */
export function facts(a: Application): { business: Fact[]; owner: Fact[] } {
  const registered = a.business.type === "REGISTERED_BUSINESS";
  // The seller gave one number; their certificate says which register it is (Figma "SEC registration").
  const register = a.documents.some((d) => d.type === "SEC_CERT") ? "SEC registration" : a.documents.some((d) => d.type === "DTI_CERT") ? "DTI registration" : "DTI/SEC registration";
  return {
    business: [
      { label: registered ? "Registered name" : "Legal name", value: a.business.legalName ?? "Not given" },
      ...(registered ? [{ label: register, value: a.business.registrationNo ?? "Not given" }] : [])
    ],
    owner: [
      { label: "Owner", value: a.owner.name },
      { label: "Email", value: `${a.owner.email} · ${a.owner.emailVerified ? "verified" : "not verified"}` },
      { label: "Account", value: `Two-step ${a.owner.twoFactor ? "on" : "off"} · joined ${formatDate(a.owner.joinedAt)}` },
      {
        label: "Payout account",
        value: a.payoutAccount ? `${accountText(a.payoutAccount)} · ${a.payoutAccount.accountName}` : "Not added"
      }
    ]
  };
}

/** "BPI •••• 2291", "GCash •••• 4417". */
export const accountText = (a: { method: string; bankName: string | null; last4: string }) => payoutSummary({ method: a.method === "GCASH" ? "GCASH" : "BANK", bankName: a.bankName, last4: a.last4 });

// --- the note to the seller ---

export const NOTE_MIN = 10;
export const NOTE_MAX = 1000;
/** The API's own rules and words. `required`: asking for changes and rejecting need one; approving doesn't. */
export function checkNote(note: string, required: boolean): string | undefined {
  const t = note.trim();
  if (t.length > NOTE_MAX) return "Use 1,000 characters or fewer";
  if (required && t.length < NOTE_MIN) return `Tell the seller why (${NOTE_MIN} characters or more)`;
  return undefined;
}

// --- history (the audit log) ---

const text = (metadata: unknown, key: string): string | null => {
  const v = metadata && typeof metadata === "object" ? (metadata as Record<string, unknown>)[key] : undefined;
  return typeof v === "string" && v ? v : null;
};

export type HistoryLook = { icon: IconName; title: string; /** The note or reason that went with it. */ note: string | null };
/** One line of the audit log about a store, in words. An action added to the API later still shows, by its own name. */
export function historyLook(h: Application["history"][number]): HistoryLook {
  const note = text(h.metadata, "note") ?? text(h.metadata, "reason");
  switch (h.action) {
    case "store.view_tin":
      return { icon: "eye", title: "Viewed the full TIN", note: null };
    case "store.view_document":
      return { icon: "external-link", title: `Opened ${documentName(text(h.metadata, "type") ?? "")}`, note: null };
    case "store.approve":
      return { icon: "circle-check", title: "Approved the seller", note };
    case "store.request_changes":
      return { icon: "message", title: "Asked for changes", note };
    case "store.reject":
      return { icon: "circle-x", title: "Rejected the application", note };
    case "store.suspend":
      return { icon: "alert-triangle", title: "Suspended the store", note };
    case "store.reactivate":
      return { icon: "circle-check", title: "Reactivated the store", note };
    case "store.rename":
      return { icon: "pencil", title: "Renamed the store", note };
    default:
      return { icon: "info", title: h.action.replace(/^store\./, "").replaceAll("_", " "), note };
  }
}

// --- empty lists ---

export function emptyText(view: ApprovalsView): { title: string; message: string } {
  if (view.q) return { title: `No applications match “${view.q}”`, message: `Searched store names and owner emails in ${TAB_LABEL[view.tab]}.` };
  switch (view.tab) {
    case "pending":
      return { title: "No one is waiting", message: "New seller applications show here, the oldest first." };
    case "changes_requested":
      return { title: "No changes requested", message: "Applications you sent back to the seller wait here until they submit again." };
    case "rejected":
      return { title: "No rejected applications", message: "Rejecting is final; those applications stay here for the record." };
    case "approved":
      return { title: "No approved sellers yet", message: "Every seller you approve is listed here." };
    case "payout_accounts":
      return { title: "No payout accounts to check", message: "When an approved seller changes where their money goes, the new account waits here until you verify it." };
  }
}
