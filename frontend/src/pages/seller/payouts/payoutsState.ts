import type { components } from "@/api/schema";
import type { IconName } from "@/components/icons/Icon";
import type { BadgeVariant } from "@/components/ui/Badge";
import { peso } from "@/lib/money";
import { formatDate, formatDay } from "@/lib/time";
import { changeBadge } from "../dashboard/dashboardState";
import type { StatView } from "../parts/StatCard";

export type SellerPayouts = components["schemas"]["SellerPayouts"];
export type PayoutRow = SellerPayouts["history"]["items"][number];
export type PayoutAccountView = NonNullable<SellerPayouts["account"]>;

// --- the history's page lives in the address: /seller/payouts?page=2 ---

/** The API's limit (GET /seller/payouts): 50 pages. */
const MAX_PAGE = 50;

export function parsePage(params: URLSearchParams): number {
  const page = Number(params.get("page"));
  return Number.isInteger(page) && page >= 1 ? Math.min(page, MAX_PAGE) : 1;
}

/** Page 1 is left out: "/seller/payouts", "/seller/payouts?page=2". */
export const payoutsHref = (page: number) => (page > 1 ? `/seller/payouts?page=${page}` : "/seller/payouts");

const count = new Intl.NumberFormat("en-US");

/** "2026-11" → [2026, 11]. */
function yearMonth(month: string): [number, number] {
  const [y = 1970, m = 1] = month.split("-").map(Number);
  return [y, m];
}

/** "2026-11" → "November" (or "November 2026" with the year). The API's months are Philippine calendar months. */
export function monthName(month: string, withYear = false): string {
  const [y, m] = yearMonth(month);
  return new Intl.DateTimeFormat("en-US", { month: "long", ...(withYear ? { year: "numeric" } : {}), timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 15)));
}

/** The month before "2026-01" is "2025-12". */
export function previousMonth(month: string): string {
  const [y, m] = yearMonth(month);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

/** "GCash •••• 0142", "BDO Unibank •••• 7890", or "bank account •••• 7890" when the bank isn't known (a payout in the history). */
export const destinationText = (method: PayoutRow["method"], last4: string, bankName?: string | null) =>
  `${method === "GCASH" ? "GCash" : (bankName ?? "bank account")} •••• ${last4}`;

// --- the three stat cards (Figma: Available now, Waiting, Paid out in November) ---

/** Why "Request payout" is off, or that it's on. Under "Available now", so the reason is next to the amount. */
export function availableNote(d: Pick<SellerPayouts, "available" | "cannotRequest">): string {
  if (!d.cannotRequest) return "Ready to pay out";
  if (d.cannotRequest.reason === "below_minimum" && d.available.centavos === 0) return "Nothing to pay out yet";
  return d.cannotRequest.message;
}

/**
 * Figma's three cards. "Available now" has no badge: Figma's "+₱9,498 released today" isn't a number the API gives
 * (decided 2026-12-12, for F6e); its note says why a payout can't be requested instead.
 */
export function statCards(d: Pick<SellerPayouts, "available" | "waiting" | "paidThisMonth" | "cannotRequest">): StatView[] {
  const { waiting, paidThisMonth } = d;
  const before = monthName(previousMonth(paidThisMonth.month));
  return [
    { key: "available", label: "Available now", value: peso(d.available.centavos), badge: null, note: availableNote(d), badgeSuffix: null },
    {
      key: "waiting",
      label: "Waiting",
      value: peso(waiting.centavos),
      badge: waiting.orders > 0 ? { label: `${count.format(waiting.orders)} ${waiting.orders === 1 ? "order" : "orders"}`, variant: "success" } : null,
      note: waiting.orders > 0 ? "released 7 days after delivery" : "No orders waiting",
      badgeSuffix: null
    },
    {
      key: "paid",
      label: `Paid out in ${monthName(paidThisMonth.month)}`,
      value: peso(paidThisMonth.centavos),
      badge: changeBadge(paidThisMonth.change),
      note: paidThisMonth.change === null ? `Nothing paid out in ${before}` : `vs ${before}`,
      badgeSuffix: null
    }
  ];
}

// --- the payout account (Figma: "GCash · 0917 •••• 142", "Verified Nov 3, 2026 · automatic payouts every Monday") ---

export type AccountTone = "ok" | "warn" | "info";
export type AccountView = {
  icon: IconName;
  tone: AccountTone;
  title: string;
  detail: string;
  badge: { label: string; variant: BadgeVariant } | null;
  /** The button on the right: "Change" (pencil, Figma) or "Add account". Both open Store settings, where the account is. */
  action: { label: string; icon: IconName | undefined; primary: boolean };
};

export function accountView(account: SellerPayouts["account"]): AccountView {
  if (!account) {
    return {
      icon: "wallet",
      tone: "info",
      title: "No payout account yet",
      detail: "Add your GCash or bank account to get paid.",
      badge: null,
      action: { label: "Add account", icon: "plus", primary: true }
    };
  }
  const title = destinationText(account.method, account.last4, account.bankName);
  if (account.verified && account.verifiedAt) {
    return {
      icon: "wallet",
      tone: "ok",
      title,
      detail: `Verified ${formatDate(account.verifiedAt)} · automatic payouts every Monday`,
      badge: { label: "Verified", variant: "success" },
      action: { label: "Change", icon: "pencil", primary: false }
    };
  }
  return {
    icon: "clock",
    tone: "warn",
    title,
    detail: "We're checking this account. Payouts start once it's verified.",
    badge: { label: "Being checked", variant: "warning" },
    action: { label: "Change", icon: "pencil", primary: false }
  };
}

/** Figma's third rule, with the next Monday's date ("Paid every Monday at 9:00 AM from ₱100 (next: Dec 14), …"). */
export function scheduleRule(schedule: SellerPayouts["schedule"], now = new Date()): string {
  return `Paid every Monday at 9:00 AM from ${peso(schedule.minimumCentavos)} (next: ${formatDay(schedule.nextAutomaticAt, now)}), or request a payout any time.`;
}

// --- Payout history (Figma's table: Date, Reference, Orders, Gross sales, Fees, Amount, Status) ---

const STATUS: Record<PayoutRow["status"], { label: string; variant: BadgeVariant }> = {
  PROCESSING: { label: "Processing", variant: "neutral" },
  PAID: { label: "Paid", variant: "success" },
  FAILED: { label: "Failed", variant: "danger" }
};
export const payoutStatus = (row: Pick<PayoutRow, "status">) => STATUS[row.status];

/**
 * The line under the reference: where it's going (processing), the transfer's reference to quote if the money doesn't
 * arrive (paid; Figma "Transfer ref GCASH 9012 3456 7890"), or why it failed (the money is back in the balance).
 */
export function payoutDetail(row: Pick<PayoutRow, "status" | "method" | "accountLast4" | "transferReference" | "failureReason">): string {
  const to = destinationText(row.method, row.accountLast4);
  if (row.status === "PAID") return row.transferReference ? `Transfer ref ${row.transferReference}` : `Paid to ${to}`;
  if (row.status === "FAILED") {
    const why = row.failureReason?.trim().replace(/\.+$/, "");
    return why ? `${why}. The money is back in your balance.` : "The transfer didn't go through. The money is back in your balance.";
  }
  return `On its way to ${to}`;
}

/** Figma "−₱6,420": the fees Vendora kept, as money out ("₱0" when none, e.g. a store's first 30 days). */
export const feesText = (centavos: number) => (centavos > 0 ? `−${peso(centavos)}` : peso(0));

export const ordersText = (n: number) => `${count.format(n)} ${n === 1 ? "order" : "orders"}`;

// --- Download statements: a menu of the last 12 Philippine months, this one first ---

const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000;

export type StatementMonth = { value: string; label: string };

export function statementMonths(now = new Date(), howMany = 12): StatementMonth[] {
  let month = new Date(now.getTime() + MANILA_OFFSET_MS).toISOString().slice(0, 7);
  const months: StatementMonth[] = [];
  for (let i = 0; i < howMany; i++) {
    months.push({ value: month, label: i === 0 ? `${monthName(month, true)} (so far)` : monthName(month, true) });
    month = previousMonth(month);
  }
  return months;
}

/** "Request payout": the Modal's question, then its result (in the same Modal). */
export function requestText(d: Pick<SellerPayouts, "available" | "account">): { title: string; message: string } {
  const to = d.account ? destinationText(d.account.method, d.account.last4, d.account.bankName) : "your payout account";
  return {
    title: `Request a payout of ${peso(d.available.centavos)}?`,
    message: `We'll send everything available now to ${to}. It usually arrives within 1–2 business days.`
  };
}

/** The result: the new payout (first in the API's answer) and where it's going, named as the account is. */
export function requestedText(payout: Pick<PayoutRow, "reference" | "amountCentavos" | "method" | "accountLast4">, account: SellerPayouts["account"]): { title: string; message: string } {
  const bankName = account && account.method === payout.method && account.last4 === payout.accountLast4 ? account.bankName : null;
  return {
    title: `${peso(payout.amountCentavos)} is on its way`,
    message: `Payout ${payout.reference} is going to ${destinationText(payout.method, payout.accountLast4, bankName)}. We've emailed you the details, and its status updates here once it's paid.`
  };
}
