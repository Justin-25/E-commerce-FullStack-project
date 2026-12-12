import type { components, paths } from "@/api/schema";
import { peso } from "@/lib/money";
import { formatDayTime, formatDay, formatWhen } from "@/lib/time";
import { METHODS } from "@/pages/checkout/checkoutApi";
import { changeBadge } from "@/pages/seller/dashboard/dashboardState";
import { payoutSummary } from "@/pages/seller/onboarding/onboardingState";
import type { StatView } from "@/pages/seller/parts/StatCard";
import { listHref, tabCount, type ListView } from "../parts/listView";

// Admin → Payouts & refunds (/admin/money/…, Finance only): what the pages show for each answer of the API, and the
// checks of their forms. Pure helpers, unit-tested in moneyState.test.ts.

export type PayoutList = components["schemas"]["AdminPayoutList"];
export type PayoutRow = components["schemas"]["AdminPayout"];
export type RefundList = components["schemas"]["AdminRefundList"];
export type RefundRow = components["schemas"]["AdminRefund"];
/** Where to send a payout's money ("Show account", logged each time). */
export type PayoutAccount = paths["/api/v1/admin/payouts/{payoutId}/account"]["post"]["responses"]["200"]["content"]["application/json"]["account"];
export type ByHand = NonNullable<paths["/api/v1/admin/refunds/{refundId}/refunded"]["post"]["requestBody"]>["content"]["application/json"];

const count = new Intl.NumberFormat("en-US");
const some = (n: number, one: string, more = `${one}s`) => `${count.format(n)} ${n === 1 ? one : more}`;

// --- the two pages and their tabs ---

export const PAYOUTS_PATH = "/admin/money/payouts";
export const REFUNDS_PATH = "/admin/money/refunds";

export const PAYOUT_TABS = ["in_progress", "failed", "paid"] as const;
export type PayoutTab = (typeof PAYOUT_TABS)[number];
export const PAYOUT_TAB_LABEL: Record<PayoutTab, string> = { in_progress: "In progress", failed: "Failed", paid: "Paid" };
export const payoutsHref = (view: ListView<PayoutTab>) => listHref(PAYOUTS_PATH, view, "in_progress");
export const payoutCount = (tab: PayoutTab, c: PayoutList["counts"] | undefined) => tabCount(c && { in_progress: c.inProgress, failed: c.failed, paid: c.paid }[tab]);

export const REFUND_TABS = ["needs_person", "retrying", "sent"] as const;
export type RefundTab = (typeof REFUND_TABS)[number];
export const REFUND_TAB_LABEL: Record<RefundTab, string> = { needs_person: "Needs a person", retrying: "Retrying", sent: "Sent" };
export const refundsHref = (view: ListView<RefundTab>) => listHref(REFUNDS_PATH, view, "needs_person");
export const refundCount = (tab: RefundTab, c: RefundList["counts"] | undefined) => tabCount(c && { needs_person: c.needsPerson, retrying: c.retrying, sent: c.sent }[tab]);

/** Figma's tab "Refunds (2 need a person)": nothing when none do (or it isn't known yet). */
export const needPersonText = (n: number | undefined): string | undefined => (n ? ` (${count.format(n)} ${n === 1 ? "needs" : "need"} a person)` : undefined);

// --- payouts ---

/** Figma's three cards: what's still to transfer, paid this week (from Monday), and failed this month. */
export function payoutStats(d: Pick<PayoutList, "counts" | "inProgressCentavos" | "oldestInProgressAt" | "paidThisWeek" | "failedThisMonth">): StatView[] {
  const change = d.paidThisWeek.change;
  return [
    {
      key: "to-transfer",
      label: "To transfer",
      value: peso(d.inProgressCentavos),
      badge: { label: some(d.counts.inProgress, "payout"), variant: "neutral" },
      note: d.oldestInProgressAt ? `oldest made ${formatDayTime(d.oldestInProgressAt)}` : "Nothing is waiting",
      badgeSuffix: null
    },
    {
      key: "paid",
      label: "Paid this week",
      value: peso(d.paidThisWeek.centavos),
      badge: changeBadge(change),
      note: change === null ? "Nothing was paid in the same days last week" : "vs the same days last week",
      badgeSuffix: null
    },
    { key: "failed", label: "Failed this month", value: count.format(d.failedThisMonth), badge: null, note: d.failedThisMonth ? "Their money is back with the sellers" : "None so far", badgeSuffix: null }
  ];
}

/** "GCash •••• 4567", "Bank •••• 2291": the account a payout was made for (the API doesn't say which bank until it's shown). */
export const payoutAccountText = (p: Pick<PayoutRow, "method" | "accountLast4">) => payoutSummary({ method: p.method, bankName: null, last4: p.accountLast4 });
/** "GCash", "BPI" */
export const accountMethod = (a: Pick<PayoutAccount, "method" | "bankName">) => (a.method === "GCASH" ? "GCash" : (a.bankName ?? "Bank"));
/** "+639171234567" → "+63 917 123 4567" (Figma), easier to check digit by digit; bank numbers stay as they are. */
export const spacedNumber = (n: string) => n.replace(/^(\+63)(\d{3})(\d{3})(\d{4})$/, "$1 $2 $3 $4");

/** The last column of "Paid" and "Failed": what happened, when, and by whom. */
export function payoutOutcome(p: PayoutRow): { title: string; detail: string } {
  const by = p.handledBy ? `by ${p.handledBy}` : null;
  if (p.status === "PAID") return { title: p.transferReference ?? "Paid", detail: [p.paidAt && formatWhen(p.paidAt), by].filter(Boolean).join(" · ") };
  return { title: p.failureReason ?? "Failed", detail: [by && `Marked ${by}`, "money back with the seller"].filter(Boolean).join(" · ") };
}

/** "Mark failed" because the seller changed their account: the reason is always the same, so it's filled in. */
export const ACCOUNT_CHANGED_REASON = "Your payout account changed after this payout was made, so we didn't send it.";

/** The API's own rules and words (admin.schemas.ts). */
export function checkReference(value: string): string | undefined {
  const t = value.trim();
  if (t.length < 4) return "Enter the transfer's reference number (4 characters or more)";
  if (t.length > 100) return "Use 100 characters or fewer";
  if (!/^[A-Za-z0-9][A-Za-z0-9 ./#-]*$/.test(t)) return "Use letters, numbers, spaces and - / . # only";
  return undefined;
}
export const REASON_MAX = 255;
export function checkReason(value: string): string | undefined {
  const t = value.trim();
  if (t.length < 10) return "Say why the transfer failed (10 characters or more)";
  if (t.length > REASON_MAX) return "Use 255 characters or fewer";
  return undefined;
}

export function payoutsEmptyText(view: ListView<PayoutTab>): { title: string; message: string } {
  if (view.q) return { title: `No payouts match “${view.q}”`, message: `Searched references and store names in ${PAYOUT_TAB_LABEL[view.tab]}.` };
  switch (view.tab) {
    case "in_progress":
      return { title: "Nothing to transfer", message: "Payouts are made every Monday at 9:00 AM, and when a seller requests one. They wait here until you send the money." };
    case "failed":
      return { title: "No failed payouts", message: "When a transfer can't go through, mark it failed: its money goes back to the seller's balance." };
    case "paid":
      return { title: "No paid payouts yet", message: "Every payout you mark paid is listed here with its transfer reference." };
  }
}

// --- refunds ---

/** "GCash", "Maya", "card": how the buyer paid, so where the money goes back to. */
export const paidWith = (r: Pick<RefundRow, "paymentMethod">) => METHODS[r.paymentMethod].short;

/** Under the order's number: "Cancelled Nov 20", "Paid twice Nov 21" (Figma). */
export function refundWhen(r: Pick<RefundRow, "reason" | "createdAt">): string {
  const what = { PACKAGE_CANCELLED: "Cancelled", DUPLICATE_PAYMENT: "Paid twice", LATE_PAYMENT_SOLD_OUT: "Paid late" }[r.reason];
  return `${what} ${formatDay(r.createdAt)}`;
}
/** Figma: "Cancelled package / Sol & Co. · GCash", "Second payment / Whole payment · Maya". */
export function refundWhat(r: Pick<RefundRow, "reason" | "store" | "paymentMethod">): { title: string; detail: string } {
  const title = { PACKAGE_CANCELLED: "Cancelled package", DUPLICATE_PAYMENT: "Second payment", LATE_PAYMENT_SOLD_OUT: "Paid after it sold out" }[r.reason];
  const method = paidWith(r);
  return { title, detail: `${r.store ?? "Whole payment"} · ${method === "card" ? "Card" : method}` };
}

/** The API's words when PayMongo already shows a refund on the payment that isn't in our records (orders/refunds.ts). */
const UNRECORDED = "PayMongo shows a refund we didn't record";
/** Trying again would be refused (the buyer could get the money twice): only "Mark as refunded" is left. */
export const isUnrecorded = (r: Pick<RefundRow, "lastError">) => r.lastError?.startsWith(UNRECORDED) ?? false;
/** That refund's id, to fill in (the API checks it with PayMongo); nothing when PayMongo shows several. */
export function unrecordedId(r: Pick<RefundRow, "lastError">): string {
  const ids = isUnrecorded(r) ? (r.lastError?.match(/ref_[A-Za-z0-9_]{6,60}/g) ?? []) : [];
  return ids.length === 1 ? (ids[0] ?? "") : "";
}

/** Figma's "Last error" column: "Insufficient balance · 72 tries"; while it's retried, when the next try is too. */
export function lastErrorText(r: Pick<RefundRow, "lastError" | "attempts" | "status" | "nextAttemptAt">, now = new Date()): { title: string; detail: string | null } {
  if (isUnrecorded(r)) return { title: UNRECORDED, detail: unrecordedId(r) || null };
  const tries = r.attempts > 0 ? some(r.attempts, "try", "tries") : null;
  const next = r.status === "PENDING" ? (r.nextAttemptAt && new Date(r.nextAttemptAt) > now ? `next try ${lowerDay(formatWhen(r.nextAttemptAt, now))}` : "next try in a few minutes") : null;
  return { title: r.lastError ?? (r.attempts > 0 ? "No answer yet" : "Not tried yet"), detail: [tries, next].filter(Boolean).join(" · ") || null };
}
const lowerDay = (when: string) => when.replace(/^(Today|Yesterday)/, (w) => w.toLowerCase());

/** The "Sent" tab's last column: how the money went back, its reference, when and by whom. */
export function sentText(r: Pick<RefundRow, "sentVia" | "sentAt" | "providerRefundId" | "manualReference" | "handledBy">): { title: string; detail: string } {
  const title = r.sentVia === "OTHER_TRANSFER" ? `Another transfer · ${r.manualReference ?? "no reference"}` : r.sentVia === "PAYMONGO_DASHBOARD" ? `In PayMongo's dashboard · ${r.providerRefundId ?? "no id"}` : "By PayMongo";
  return { title, detail: [r.sentAt && formatWhen(r.sentAt), r.handledBy && `by ${r.handledBy}`].filter(Boolean).join(" · ") };
}

/** Figma's warning above the list, for as long as a refund needs a person. */
export const needPersonTitle = (n: number) => `${some(n, "refund")} ${n === 1 ? "needs" : "need"} a person`;

/** The API's own rules and words for the two ways to mark a refund as refunded (admin.schemas.ts). */
export function checkRefundId(value: string): string | undefined {
  const t = value.trim();
  if (!t) return "Enter PayMongo's refund id";
  return /^ref_[A-Za-z0-9_]{6,60}$/.test(t) ? undefined : "PayMongo refund ids look like ref_ followed by letters and numbers";
}
export const NOTE_MAX = 255;
export const checkNote = (value: string) => (value.trim().length > NOTE_MAX ? "Use 255 characters or fewer" : undefined);

export function refundsEmptyText(view: ListView<RefundTab>): { title: string; message: string } {
  if (view.q) return { title: `No refunds match “${view.q}”`, message: `Searched order numbers and buyers' emails in ${REFUND_TAB_LABEL[view.tab]}.` };
  switch (view.tab) {
    case "needs_person":
      return { title: "No refund needs a person", message: "Refunds go back through PayMongo by themselves. One that PayMongo refuses for 3 days waits here." };
    case "retrying":
      return { title: "Nothing is being retried", message: "When PayMongo refuses a refund, it's tried again every hour for 3 days. Those show here meanwhile." };
    case "sent":
      return { title: "No refunds sent yet", message: "Every refund that went back to a buyer is listed here." };
  }
}
