import type { components, paths } from "@/api/schema";
import { ROLE_NAME, type AdminRole } from "@/auth/adminRoles";
import type { MenuChoice } from "@/components/ui/MenuChoices";
import { formatDay } from "@/lib/time";
import { documentName } from "../approvals/approvalsState";
import { flagReasonText } from "../dashboard/adminDashboardState";
import { parsePage } from "../parts/listView";

// Admin → Audit log (/admin/audit, every admin): the filters in the address, and each entry in plain words (the API
// writes the first line, `summary`; the second line comes from what was recorded with it). Pure helpers, unit-tested
// in auditState.test.ts.

export type AuditLog = components["schemas"]["AuditLogPage"];
export type AuditEntry = AuditLog["items"][number];
export type AuditArea = NonNullable<NonNullable<paths["/api/v1/admin/audit"]["get"]["parameters"]["query"]>["area"]>;

/** Figma "All areas ▾". */
export const AREAS: readonly MenuChoice<AuditArea | "">[] = [
  { value: "", label: "All areas" },
  { value: "stores", label: "Stores" },
  { value: "users", label: "Users" },
  { value: "payouts", label: "Payouts" },
  { value: "refunds", label: "Refunds" },
  { value: "listings", label: "Listings" },
  { value: "admins", label: "Admin roles" },
  { value: "ai", label: "Vendora AI" }
];

/** Empty text: that filter is off. `actor` and `target` are ids; the dates are Philippine days ("2026-11-27"). */
export type AuditView = { area: AuditArea | ""; actor: string; target: string; from: string; to: string; page: number };
export const ALL: AuditView = { area: "", actor: "", target: "", from: "", to: "", page: 1 };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Noon in Manila: the same calendar day in any nearby time zone. */
const dayDate = (day: string) => new Date(`${day}T12:00:00+08:00`);
const isDay = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(dayDate(d).getTime());

/** Filters the API wouldn't take (a mistyped address) are left out, so the page never ends in an error about them. */
export function parseAuditView(params: URLSearchParams): AuditView {
  const get = (key: string, ok: (v: string) => boolean) => {
    const v = params.get(key) ?? "";
    return ok(v) ? v : "";
  };
  const from = get("from", isDay);
  const to = get("to", isDay);
  return {
    area: AREAS.find((a) => a.value === params.get("area"))?.value ?? "",
    actor: get("actor", (v) => UUID.test(v)),
    target: get("target", (v) => UUID.test(v)),
    ...(datesProblem(from, to) ? { from: "", to: "" } : { from, to }),
    page: parsePage(params)
  };
}

/** Other pages link here for one record: auditHref({ ...ALL, target: store.id }). */
export function auditHref(view: AuditView): string {
  const params = new URLSearchParams();
  for (const key of ["area", "actor", "target", "from", "to"] as const) if (view[key]) params.set(key, view[key]);
  if (view.page > 1) params.set("page", String(view.page));
  const query = params.toString();
  return query ? `/admin/audit?${query}` : "/admin/audit";
}

export const filtered = (v: AuditView) => Boolean(v.area || v.actor || v.target || v.from || v.to);

// --- the filters ---

/** "All admins", then everyone who is an admin now; someone filtered on who isn't one any more keeps their name. */
export function adminChoices(admins: AuditLog["admins"] | undefined, actor: string, items: readonly AuditEntry[] = []): MenuChoice<string>[] {
  const list = (admins ?? []).map((a) => ({ value: a.id, label: a.name }));
  const known = !actor || list.some((a) => a.value === actor);
  return [{ value: "", label: "All admins" }, ...list, ...(known ? [] : [{ value: actor, label: items.find((i) => i.actor?.id === actor)?.actor?.name ?? "One admin" }])];
}

/** Figma "Nov 1 – Nov 27"; "All dates" without any. */
export function datesText(from: string, to: string, now = new Date()): string {
  const day = (d: string) => formatDay(dayDate(d).toISOString(), now);
  if (from && to) return from === to ? day(from) : `${day(from)} – ${day(to)}`;
  return from ? `From ${day(from)}` : to ? `Until ${day(to)}` : "All dates";
}
/** The API's own rule and words. */
export const datesProblem = (from: string, to: string): string | undefined => (from && to && from > to ? "The start date is after the end date" : undefined);
/** Today in the Philippines, "2026-11-17": the last day there can be entries for. */
export const manilaToday = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);

/** What the one-record filter is about: its name from the entries themselves. */
export const targetName = (target: string, items: readonly AuditEntry[] | undefined): string => items?.find((i) => i.target?.id === target)?.target?.label ?? "one record";

// --- an entry ---

type Meta = Record<string, unknown>;
const text = (m: Meta, key: string): string | null => {
  const v = m[key];
  return typeof v === "string" && v.trim() ? v.trim() : null;
};
const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const roleNames = (v: unknown) => list(v).map((r) => ROLE_NAME[r as AdminRole] ?? r).join(", ");

/** Figma's second line: the reason, note or reference recorded with the action; null when there's nothing to add. */
export function entryDetail(e: Pick<AuditEntry, "action" | "metadata">): string | null {
  const m: Meta = e.metadata && typeof e.metadata === "object" && !Array.isArray(e.metadata) ? (e.metadata as Meta) : {};
  const parts: (string | null)[] = [];
  switch (e.action) {
    case "payout.mark_paid":
      parts.push(text(m, "transferReference") && `Transfer ref ${text(m, "transferReference")}`);
      break;
    case "refund.mark_sent":
      parts.push(text(m, "providerRefundId") ? `PayMongo refund ${text(m, "providerRefundId")}` : text(m, "reference") && `Transfer ref ${text(m, "reference")}`, text(m, "note"));
      break;
    case "refund.retry":
      parts.push(typeof m.attempt === "number" ? `Try ${m.attempt}` : null);
      break;
    case "store.view_document":
      parts.push(documentName(text(m, "type") ?? ""));
      break;
    case "store.rename": {
      const to = m.to && typeof m.to === "object" ? text(m.to as Meta, "slug") : null;
      parts.push(to && `New address: /stores/${to}`);
      break;
    }
    case "store.suspend":
      parts.push(text(m, "reason") ?? (text(m, "until") && `Until ${formatDay(text(m, "until") ?? "")}`));
      break;
    case "user.suspend":
      parts.push(text(m, "reason"), m.storeSuspended === true ? "their store too" : null);
      break;
    case "user.two_factor_reset_requested":
      parts.push(text(m, "identityCheck"));
      break;
    case "product.keep":
      parts.push(text(m, "warning"));
      break;
    case "product.ai_flag":
      parts.push(m.declined === true ? null : flagReasonText(text(m, "reason") ?? ""));
      break;
    case "admin.create":
    case "admin.change_roles":
      parts.push(roleNames(m.roles) || "No roles");
      break;
    default:
      parts.push(text(m, "note") ?? text(m, "reason"));
  }
  if (m.via === "command") parts.push("A command on the server");
  return parts.filter(Boolean).join(" · ") || null;
}

/** Who did it: an admin, or Vendora itself (an AI flag, a suspension that ended). Null: a command on the server. */
export function entryActor(e: Pick<AuditEntry, "action" | "metadata" | "actor">): string | null {
  if (e.actor) return e.actor.name;
  if (e.action === "product.ai_flag") return "Vendora AI";
  return (e.metadata as Meta | null)?.via === "automatic" ? "Automatic" : null;
}
