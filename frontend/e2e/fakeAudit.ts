import type { Page } from "@playwright/test";
import { err, fakeAdmin } from "./fakeAdmin";
import { json } from "./fakeApi";
import { NOW } from "./fakeSellerOrders";

// Admin → Audit log for the end-to-end tests, answered like the API (backend admin/auditLog.service.ts): every admin
// may read it; newest first, 50 a page; filters by area, admin, one record, and Philippine days (both included; 400
// when the first is after the last). `admins` is everyone who is an admin now.

const AREA: Record<string, string[]> = { stores: ["store."], users: ["user."], payouts: ["payout.", "payout_account."], refunds: ["refund."], listings: ["product."], admins: ["admin."], ai: ["ai."] };
export const auditId = (n: number) => `0193b2c4-0000-7000-d000-${String(n).padStart(12, "0")}`;
export const SAM = { id: auditId(901), name: "Sam Support" };
export const FE = { id: auditId(902), name: "Fe Finance" };
export const LUMEN_ID = auditId(801);

type Entry = { id: string; at: string; action: string; summary: string; actor: { id: string; name: string } | null; target: { type: string; id: string; label: string | null } | null; ip: string | null; metadata: unknown };
const entry = (n: number, at: string, action: string, summary: string, more: Partial<Entry> = {}): Entry => ({ id: auditId(n), at, action, summary, actor: SAM, target: null, ip: "203.177.12.4", metadata: null, ...more });
const store = (id: string, label: string) => ({ type: "store", id, label });

/** Figma's five entries (Today is Tuesday Nov 17), and one by Vendora AI. */
export const figmaEntries = (): Entry[] => [
  entry(1, "2026-11-17T01:41:00.000Z", "store.suspend", "Suspended store Urban Threads PH", { target: store(auditId(802), "Urban Threads PH"), metadata: { reason: "Counterfeit listings reported by 3 buyers." } }),
  entry(2, "2026-11-17T01:12:00.000Z", "payout.mark_paid", "Marked payout PO-2026-1116-K4Q2 paid", { actor: FE, ip: "112.198.4.20", target: { type: "payout", id: auditId(803), label: "PO-2026-1116-K4Q2" }, metadata: { transferReference: "GCASH 9012 3456 7890" } }),
  entry(3, "2026-11-16T15:30:00.000Z", "product.ai_flag", 'Vendora AI flagged listing "Smart Watch Ultra 49mm" (GadgetHub Manila) (risk 91)', { actor: null, ip: null, target: { type: "product", id: auditId(804), label: "Smart Watch Ultra 49mm" }, metadata: { riskScore: 91, reason: "COUNTERFEIT", declined: false } }),
  entry(4, "2026-11-16T08:03:00.000Z", "user.two_factor_reset_requested", "Started a two-step reset for Carlo Reyes", { metadata: { identityCheck: "Matched a selfie with the ID on file (video call)." } }),
  entry(5, "2026-11-16T06:15:00.000Z", "store.view_tin", "Viewed the full TIN of Lumen Home Studio", { target: store(LUMEN_ID, "Lumen Home Studio") }),
  entry(6, "2026-11-14T01:00:00.000Z", "store.approve", "Approved store Lumen Home Studio", { actor: null, ip: null, target: store(LUMEN_ID, "Lumen Home Studio"), metadata: { via: "command", note: null } })
];

const PAGE_SIZE = 50;
export async function fakeAudit(page: Page, { entries = figmaEntries(), ...admin }: { entries?: Entry[] } & Parameters<typeof fakeAdmin>[1] = {}) {
  const base = await fakeAdmin(page, admin);
  const s = Object.assign(base, { entries, /** The questions asked: "area=payouts&page=1". */ asked: [] as string[] });
  await s.on("GET", /^\/audit$/, {}, (r, { query }) => {
    s.asked.push(query.toString());
    const get = (k: string) => query.get(k) ?? "";
    if (get("from") && get("to") && get("from") > get("to")) return json(r, 400, err("VALIDATION_ERROR", "Some fields are invalid", { fields: [{ path: "from", message: "The start date is after the end date" }] }));
    const day = (d: string, plus = 0) => new Date(Date.parse(`${d}T00:00:00+08:00`) + plus * 86_400_000).toISOString();
    const found = s.entries
      .filter(
        (e) =>
          (!get("area") || (AREA[get("area")] ?? []).some((p) => e.action.startsWith(p))) &&
          (!get("actor") || e.actor?.id === get("actor")) &&
          (!get("target") || e.target?.id === get("target")) &&
          (!get("from") || e.at >= day(get("from"))) &&
          (!get("to") || e.at < day(get("to"), 1))
      )
      .sort((a, b) => b.at.localeCompare(a.at));
    const pageNo = Number(get("page") || "1");
    return json(r, 200, { items: found.slice((pageNo - 1) * PAGE_SIZE, pageNo * PAGE_SIZE), admins: [FE, SAM], page: pageNo, pageSize: PAGE_SIZE, totalItems: found.length, totalPages: Math.ceil(found.length / PAGE_SIZE) });
  });
  return s;
}

/** Enough entries for more than one page: the newest is "Viewed the full TIN of Store 120". */
export const manyEntries = (n: number) => Array.from({ length: n }, (_, i) => entry(1000 + i, new Date(NOW.getTime() - (n - i) * 60_000).toISOString(), "store.view_tin", `Viewed the full TIN of Store ${i + 1}`));
