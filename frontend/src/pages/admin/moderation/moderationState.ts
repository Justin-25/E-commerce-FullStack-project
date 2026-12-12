import type { components } from "@/api/schema";
import type { IconName } from "@/components/icons/Icon";
import type { BadgeVariant } from "@/components/ui/Badge";
import { formatDay, formatDayTime, formatMonth } from "@/lib/time";
import type { AttentionTone } from "@/pages/seller/parts/AttentionRow";
import { listHref, parseListView, type ListView } from "../parts/listView";

// Admin → Product moderation (/admin/moderation, Moderation): listings shoppers reported or Vendora AI flagged, and the
// decision about one. What the page says for each answer of the API, and the addresses it lives at. Pure helpers,
// unit-tested in moderationState.test.ts.

export type ModerationQueue = components["schemas"]["ModerationQueue"];
export type QueueRow = ModerationQueue["items"][number];
export type Listing = components["schemas"]["ModerationListing"];
export type Report = Listing["reports"][number];

export const MODERATION_TABS = ["open", "ai", "resolved"] as const;
export type ModerationTab = (typeof MODERATION_TABS)[number];
export type ModerationView = ListView<ModerationTab>;
export const TAB_LABEL: Record<ModerationTab, string> = { open: "Open", ai: "AI flags", resolved: "Decided" };
/** The way back from a listing, on phones. */
export const BACK_LABEL: Record<ModerationTab, string> = { open: "Open reports", ai: "AI flags", resolved: "Decided listings" };
export const ORDER_TEXT: Record<ModerationTab, string> = { open: "Most reports first", ai: "Riskiest first", resolved: "Latest decision first" };

export const parseView = (params: URLSearchParams): ModerationView => parseListView(params, MODERATION_TABS);
/** The queue, or one listing beside it: the tab, search and page stay in the address. */
export const moderationHref = (view: ModerationView, productId?: string): string => listHref(`/admin/moderation${productId ? `/${productId}` : ""}`, view, "open");
/** From another page: one listing, with the queue it's waiting in. */
export const listingHref = (productId: string, tab: ModerationTab = "open"): string => moderationHref({ tab, q: "", page: 1 }, productId);

const count = new Intl.NumberFormat("en-US");
const some = (n: number, one: string, many = `${one}s`) => `${count.format(n)} ${n === 1 ? one : many}`;

/** The badges in the top bar; none when nothing waits. */
export function waitingBadges(counts: ModerationQueue["counts"] | undefined): { key: string; label: string; variant: BadgeVariant }[] {
  if (!counts) return [];
  return [
    ...(counts.open ? [{ key: "open", label: `${some(counts.open, "listing")} reported`, variant: "deal" as const }] : []),
    ...(counts.ai ? [{ key: "ai", label: some(counts.ai, "AI flag"), variant: "ai" as const }] : [])
  ];
}

export function emptyText(view: ModerationView): { title: string; message: string } {
  if (view.q) return { title: `No listings match “${view.q}”`, message: `Searched listing titles and store names in ${TAB_LABEL[view.tab]}.` };
  switch (view.tab) {
    case "ai":
      return { title: "No AI flags", message: "Listings that Vendora AI finds risky, or can't check, show here." };
    case "resolved":
      return { title: "Nothing decided yet", message: "Listings you keep or remove show here." };
    default:
      return { title: "No open reports", message: "Listings that shoppers report show here." };
  }
}

// --- the queue ---

/** Figma's queue is narrow: the reasons in a few words (the listing itself has the API's full ones). */
const SHORT_REASON: Record<string, string> = {
  COUNTERFEIT: "Counterfeit or fake",
  MISLEADING: "Photos don't match",
  PROHIBITED: "Prohibited item",
  MISSING_PERMIT: "Missing permit",
  OFFENSIVE: "Offensive",
  OTHER: "Something else",
  AI_DECLINED: "Vendora AI couldn't check it"
};
const shortReason = (reason: string | undefined) => SHORT_REASON[reason ?? ""] ?? "Something else";
/** Red for what may harm a buyer (the dashboard's rule too). */
const serious = (reason: string | undefined) => reason === "COUNTERFEIT" || reason === "PROHIBITED";

/** "Risk 94"; a listing Claude declined to read has no score. */
const riskText = (score: number | null | undefined) => (typeof score === "number" ? `Risk ${score}` : "No score");

/** A card in the queue: the line under its title, and its badge. */
export function queueLook(row: QueueRow, tab: ModerationTab, now = new Date()): { line: string; badge: { label: string; variant: BadgeVariant } } {
  const reason = row.reasons[0]?.reason;
  if (tab === "ai") {
    const score = row.ai?.riskScore;
    return { line: `${row.store.name} · ${shortReason(reason)}`, badge: { label: riskText(score), variant: typeof score === "number" ? "deal" : "neutral" } };
  }
  if (tab === "resolved") {
    return { line: `${row.store.name}${row.decidedAt ? ` · decided ${formatDay(row.decidedAt, now)}` : ""}`, badge: row.product.status === "REMOVED" ? { label: "Removed", variant: "danger" } : row.product.status === "ACTIVE" ? { label: "Live", variant: "success" } : { label: "Inactive", variant: "neutral" } };
  }
  const others = row.reasons.length - 1;
  return { line: `${row.store.name} · ${some(row.reports, "report")}`, badge: { label: `${shortReason(reason)}${others > 0 ? ` +${others}` : ""}`, variant: serious(reason) ? "deal" : "neutral" } };
}

// --- one listing ---

const isLive = (l: Pick<Listing, "product" | "store">) => l.product.status === "ACTIVE" && l.store.status === "APPROVED";

/** Figma "Live: shoppers can see it", and what hides a listing that isn't. `live`: its page can be opened. */
export function listingStatus(l: Pick<Listing, "product" | "store">): { label: string; variant: BadgeVariant; live: boolean } {
  if (isLive(l)) return { label: "Live: shoppers can see it", variant: "success", live: true };
  switch (l.product.status) {
    case "REMOVED":
      return { label: "Removed: shoppers can't see it", variant: "danger", live: false };
    case "ACTIVE":
      return { label: "Hidden: its store isn't live", variant: "warning", live: false };
    case "DRAFT":
      return { label: "Draft: shoppers can't see it", variant: "neutral", live: false };
    default:
      return { label: "Inactive: shoppers can't see it", variant: "neutral", live: false };
  }
}

/** Figma "seller since Sep 2026 · no warnings"; with warnings they're a line of their own (warningsText). */
export const storeSince = (s: Listing["store"]): string => [s.approvedAt && `seller since ${formatMonth(s.approvedAt)}`, s.warningsIn90Days === 0 && "no warnings"].filter(Boolean).join(" · ");

/** Figma "1 warning in the last 90 days", with what the latest was about (it decides whether the next one suspends). */
export function warningsText(s: Listing["store"], now = new Date()): string | null {
  if (s.warningsIn90Days === 0) return null;
  const latest = s.warnings[0];
  return `${some(s.warningsIn90Days, "warning")} in the last 90 days${latest ? ` · ${s.warningsIn90Days === 1 ? "" : "the latest "}${formatDay(latest.at, now)}: “${latest.reason}”` : ""}`;
}

export const suspendedText = (s: Listing["store"], now = new Date()): string | null => (s.suspendedForWarningsUntil ? `The store is suspended for its warnings until ${formatDay(s.suspendedForWarningsUntil, now)}` : null);

export function removedText(l: Pick<Listing, "product">, now = new Date()): { title: string; reason: string | null } | null {
  const r = l.product.removed;
  return r && { title: `Removed${r.by ? ` by ${r.by}` : ""}${r.at ? ` on ${formatDay(r.at, now)}` : ""}`, reason: r.reason };
}

/** Open reports first; what was decided before goes in a card of its own. */
export const splitReports = (reports: readonly Report[]) => ({ open: reports.filter((r) => r.status === "OPEN"), decided: reports.filter((r) => r.status !== "OPEN") });

/** Figma "3 open reports · 2 from buyers" and "1 open flag · from Vendora AI"; both kinds together too. */
export function openTitle(open: readonly Report[]): string {
  const ai = open.filter((r) => r.source === "AI").length;
  const reports = open.length - ai;
  const buyers = open.filter((r) => r.order).length;
  if (!open.length) return "No open reports";
  if (!reports) return `${some(ai, "open flag")} · from Vendora AI`;
  return [some(reports, "open report"), buyers > 0 && `${count.format(buyers)} from ${buyers === 1 ? "a buyer" : "buyers"}`, ai > 0 && some(ai, "AI flag")].filter(Boolean).join(" · ");
}

/** Figma's rows: who reported it (never more than "Maria S."), and whether they bought it. */
export function reportLook(r: Report, live: boolean, now = new Date()): { icon: IconName; tone: AttentionTone; title: string; detail: string } {
  const day = formatDay(r.at, now);
  const verb = r.status === "REMOVED" ? "removed" : "kept";
  const decided = r.status === "OPEN" ? null : `${verb}${r.decidedBy ? ` by ${r.decidedBy}` : ""}${r.decidedAt ? ` on ${formatDay(r.decidedAt, now)}` : ""}`;
  if (r.source === "AI") {
    return {
      icon: "sparkles",
      tone: "ai",
      title: `${r.label}${r.riskScore === null ? "" : ` · risk ${r.riskScore}`}`,
      detail: ["Vendora AI", day, decided ?? (live && "the listing stays live until you decide")].filter(Boolean).join(" · ")
    };
  }
  return {
    icon: "message",
    tone: r.order ? "warn" : "info",
    title: `${r.label}${r.message ? ` · “${r.message}”` : ""}`,
    detail: [r.reporter ?? "A closed account", r.order && `bought it (order ${r.order})`, day, decided].filter(Boolean).join(" · ")
  };
}

// --- Vendora AI's check ---

export type AiPanel =
  | { kind: "none"; title: string; detail: string }
  /** `flagged`: it opened a flag, so Figma's whole panel; a listing only shoppers reported gets one line. */
  | { kind: "result"; flagged: boolean; risk: string; risky: boolean; reason: string; note: string | null; quotes: string[]; checked: string; changed: string | null };

export function aiPanel(l: Pick<Listing, "aiCheck" | "reports">, now = new Date()): AiPanel {
  const { state, result } = l.aiCheck;
  if (!result) {
    return state === "waiting"
      ? { kind: "none", title: "Vendora AI check · waiting", detail: "Its first check is on its way. The result shows here." }
      : { kind: "none", title: "Vendora AI check · not checked yet", detail: "Listings are checked when they're published or changed." };
  }
  return {
    kind: "result",
    flagged: l.reports.some((r) => r.source === "AI"),
    risk: riskText(result.riskScore),
    risky: result.risky,
    reason: result.label ?? "Looks fine",
    note: result.note,
    quotes: result.quotes,
    checked: `${formatDayTime(result.checkedAt, now)}${result.withPhoto ? " with the cover photo" : ""}`,
    changed: state === "waiting" ? "The listing changed since then; a new check is on its way." : state === "outdated" ? "The listing changed since then, and hasn't been checked again." : null
  };
}

// --- the decisions ---

/** What "Warn the seller" will do, so nobody suspends a store by surprise (backend moderation.service.ts warn()). */
export function warnEffect(s: Listing["store"]): string {
  if (s.warningsIn90Days === 0) return `${s.name} also gets a warning.`;
  const nth = s.warningsIn90Days === 1 ? "a second warning" : `warning number ${s.warningsIn90Days + 1}`;
  if (s.status !== "APPROVED") return `${s.name} also gets ${nth} within 90 days. It isn't live now, so that doesn't change.`;
  return `It's ${nth} within 90 days, so ${s.name} is suspended for 7 days, starting now.`;
}

/** The store went down with this decision: its result says so. */
export const suspendedNow = (before: Listing["store"], after: Listing["store"], now = new Date()): string =>
  !before.suspendedForWarningsUntil && after.suspendedForWarningsUntil ? ` ${after.name} is suspended until ${formatDay(after.suspendedForWarningsUntil, now)}.` : "";

/** The warning "Restore listing" can take back: the latest one given for this listing. */
export const ownWarning = (s: Listing["store"]) => s.warnings.find((w) => w.thisListing) ?? null;
