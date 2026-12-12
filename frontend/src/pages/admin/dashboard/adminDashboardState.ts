import type { components } from "@/api/schema";
import type { AdminRole } from "@/auth/adminRoles";
import type { IconName } from "@/components/icons/Icon";
import { peso } from "@/lib/money";
import { formatSince } from "@/lib/time";
import { changeBadge, shortPeso } from "@/pages/seller/dashboard/dashboardState";
import type { AttentionTone } from "@/pages/seller/parts/AttentionRow";
import type { ChartBar } from "@/pages/seller/parts/BarChart";
import type { StatView } from "@/pages/seller/parts/StatCard";

// Admin → Dashboard (/admin): what the page says for the API's numbers. Pure helpers, unit-tested in
// adminDashboardState.test.ts. Days are Philippine days, like the API's.

export type AdminDashboard = components["schemas"]["AdminDashboard"];
type Waiting = AdminDashboard["waiting"];

const count = new Intl.NumberFormat("en-US");
const some = (n: number, one: string, many = `${one}s`) => `${count.format(n)} ${n === 1 ? one : many}`;

const MANILA = { timeZone: "Asia/Manila" } as const;
const monthLong = new Intl.DateTimeFormat("en-US", { ...MANILA, month: "long" });
const monthShort = new Intl.DateTimeFormat("en-US", { ...MANILA, month: "short" });
const dayNumber = new Intl.DateTimeFormat("en-US", { ...MANILA, day: "numeric" });
const fullDay = new Intl.DateTimeFormat("en-US", { ...MANILA, weekday: "long", month: "short", day: "numeric" });
/** A Philippine day ("2026-11-17") at noon in Manila. */
const noon = (day: string) => new Date(`${day}T12:00:00+08:00`);

/** "2026-11" so far: its name, the one before it, and the days counted ("1–17"; the 1st alone is "1"). */
function monthSoFar(month: string, now: Date) {
  const first = noon(`${month}-01`);
  const before = new Date(first.getTime() - 24 * 3_600_000);
  const today = Number(dayNumber.format(now));
  const lastBefore = Number(dayNumber.format(before));
  const days = (n: number) => (n === 1 ? "1" : `1–${n}`);
  // March 1–31 is compared with the whole of February (the API never goes past a month's end).
  return { name: monthLong.format(first), days: days(today), before: `${monthShort.format(before)} ${days(Math.min(today, lastBefore))}` };
}

/** Figma's badge in the top bar: "November 1–17". */
export const periodText = (month: string, now = new Date()) => {
  const m = monthSoFar(month, now);
  return `${m.name} ${m.days}`;
};

/** Figma "₱12.4M": short from a million, in full below it. */
const bigPeso = (centavos: number) => (centavos >= 100_000_000 ? shortPeso(centavos) : peso(centavos));

/** Figma's four stat cards: sales and orders this month against the same days of last month, and the two queues. */
export function statCards(d: Pick<AdminDashboard, "month" | "sales" | "orders" | "waiting">, now = new Date()): StatView[] {
  const { before } = monthSoFar(d.month, now);
  const vs = (change: number | null, what: string) => (change === null ? `No ${what} on ${before}` : `vs ${before}`);
  const w = d.waiting;
  return [
    { key: "sales", label: "Sales this month (GMV)", value: bigPeso(d.sales.gmvCentavos), badge: changeBadge(d.sales.change), note: vs(d.sales.change, "sales"), badgeSuffix: null },
    { key: "orders", label: "Orders", value: count.format(d.orders.count), badge: changeBadge(d.orders.change), note: vs(d.orders.change, "orders"), badgeSuffix: null },
    {
      key: "applications",
      label: "Seller applications",
      value: count.format(w.applications),
      badge: w.changesRequested > 0 ? { label: `${count.format(w.changesRequested)} asked to change`, variant: "neutral" } : null,
      note: w.oldestApplicationAt ? `oldest waiting ${formatSince(w.oldestApplicationAt, now.getTime())}` : "Nobody is waiting",
      badgeSuffix: null
    },
    {
      key: "refunds",
      label: "Refunds needing a person",
      value: count.format(w.refundsNeedingAPerson),
      badge: w.refundsRetrying > 0 ? { label: `${count.format(w.refundsRetrying)} retrying`, variant: "warning" } : null,
      note: w.refundsNeedingAPerson > 0 ? "PayMongo refused 3 days" : w.refundsRetrying > 0 ? "sent again every hour" : "All refunds went through",
      badgeSuffix: null
    }
  ];
}

// --- orders per day ---

/** 14 bars labelled with the day of the month (Figma "4 … 17"), today last. */
export function orderBars(days: AdminDashboard["ordersPerDay"]): ChartBar[] {
  const max = Math.max(0, ...days.map((d) => d.orders));
  return days.map((d, i) => ({
    day: d.day,
    label: dayNumber.format(noon(d.day)),
    fullLabel: fullDay.format(noon(d.day)),
    short: count.format(d.orders),
    amount: some(d.orders, "order"),
    heightPct: max > 0 ? Math.round((d.orders / max) * 1000) / 10 : 0,
    today: i === days.length - 1
  }));
}

/** Figma "November 4–17 · today highlighted"; "Nov 28 – Dec 11" across two months. */
export function chartSummary(days: AdminDashboard["ordersPerDay"]): string {
  const [first, last] = [days[0], days.at(-1)];
  if (!first || !last) return "";
  const [from, to] = [noon(first.day), noon(last.day)];
  const range =
    monthLong.format(from) === monthLong.format(to)
      ? `${monthLong.format(from)} ${dayNumber.format(from)}–${dayNumber.format(to)}`
      : `${monthShort.format(from)} ${dayNumber.format(from)} – ${monthShort.format(to)} ${dayNumber.format(to)}`;
  return `${range} · today highlighted`;
}

// --- Waiting for a person ---

export type WaitingRow = { key: string; icon: IconName; tone: AttentionTone; title: string; detail: string; role: AdminRole; action: { label: string; sr: string; href: string; quiet?: boolean } };

/** Figma's list, only what's actually waiting. `role`: who can do it (the button is left out for the others). */
export function waitingRows(w: Waiting, now = Date.now()): WaitingRow[] {
  const rows: (WaitingRow | false)[] = [
    w.applications > 0 && {
      key: "applications",
      icon: "badge-check",
      tone: "warn",
      title: some(w.applications, "seller application"),
      detail: w.oldestApplicationAt ? `The oldest has waited ${formatSince(w.oldestApplicationAt, now)}` : "Waiting for a decision",
      role: "SUPPORT",
      action: { label: "Review", sr: " the seller applications", href: "/admin/approvals" }
    },
    w.payoutAccountsToCheck > 0 && {
      key: "accounts",
      icon: "wallet",
      tone: "info",
      title: `${some(w.payoutAccountsToCheck, "payout account")} to check`,
      detail: "Changed by approved sellers; payouts wait until verified",
      role: "SUPPORT",
      action: { label: "Check", sr: " the payout accounts", href: "/admin/approvals?tab=payout_accounts" }
    },
    w.refundsNeedingAPerson > 0 && {
      key: "refunds",
      icon: "rotate-ccw",
      tone: "danger",
      title: w.refundsNeedingAPerson === 1 ? "1 refund needs a person" : `${count.format(w.refundsNeedingAPerson)} refunds need a person`,
      detail: `PayMongo refused ${w.refundsNeedingAPerson === 1 ? "it" : "them"} for 3 days`,
      role: "FINANCE",
      action: { label: "Open", sr: " the refunds", href: "/admin/money/refunds" }
    },
    w.payoutsInProgress > 0 && {
      key: "payouts",
      icon: "banknote",
      tone: "info",
      title: `${some(w.payoutsInProgress, "payout")} in progress`,
      detail: `${peso(w.payoutsInProgressCentavos)} on its way to sellers`,
      role: "FINANCE",
      action: { label: "View", sr: " the payouts", href: "/admin/money/payouts", quiet: true }
    }
  ];
  return rows.filter((r) => r !== false);
}

// --- flagged listings ---

const FLAG_REASON: Record<string, string> = {
  COUNTERFEIT: "counterfeit",
  MISLEADING: "misleading",
  PROHIBITED: "prohibited item",
  MISSING_PERMIT: "missing permit",
  OFFENSIVE: "offensive",
  OTHER: "something else",
  AI_DECLINED: "couldn't be checked"
};

const flagReason = (reason: string) => FLAG_REASON[reason] ?? "something else";
/** "Counterfeit": on its own (the audit log). */
export const flagReasonText = (reason: string) => flagReason(reason).replace(/^./, (c) => c.toUpperCase());
/** "GadgetHub Manila · buyer report: counterfeit", "Scent & Co. · Vendora AI: misleading". */
export function flagDetail(f: AdminDashboard["queues"]["flaggedListings"][number]): string {
  const reason = flagReason(f.reason);
  return `${f.product.store} · ${f.source === "AI" ? "Vendora AI" : "buyer report"}: ${reason}`;
}
/** Red for a fake or a banned item, amber for the rest. */
export const flagTone = (reason: string): AttentionTone => (reason === "COUNTERFEIT" || reason === "PROHIBITED" ? "danger" : "warn");
