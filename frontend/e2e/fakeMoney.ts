import type { Page } from "@playwright/test";
import { ADMIN_NAME, err, fakeAdmin, invalid, REAUTH } from "./fakeAdmin";
import { json } from "./fakeApi";
import { NOW } from "./fakeSellerOrders";

// Admin → Payouts & refunds for the end-to-end tests, answered like the API (backend admin/money.service.ts): Finance
// only; payouts in progress oldest first, the others newest first, 20 a page, searched by reference or store; "Show
// account" (logged; never one the seller changed since: 409 account_changed); Mark paid / Mark failed (only while in
// progress: 409 not_processing; "Confirm it's you"). Refunds searched by order number or email; "Try again now" (409
// unrecorded_refund when PayMongo already shows a refund) and "Mark as refunded", whose PayMongo id must be a refund
// PayMongo has, of the same amount.

type Payout = {
  id: string;
  reference: string;
  status: "PROCESSING" | "PAID" | "FAILED";
  store: string;
  amountCentavos: number;
  orders: number;
  method: "GCASH" | "BANK";
  bankName: string | null;
  accountName: string;
  accountNumber: string;
  accountChanged: boolean;
  createdAt: string;
  paidAt: string | null;
  transferReference: string | null;
  failureReason: string | null;
  handledBy: string | null;
};
type Refund = {
  id: string;
  order: string;
  buyer: { name: string; email: string };
  store: string | null;
  amountCentavos: number;
  reason: "PACKAGE_CANCELLED" | "DUPLICATE_PAYMENT" | "LATE_PAYMENT_SOLD_OUT";
  paymentMethod: "GCASH" | "MAYA" | "CARD";
  status: "FAILED" | "PENDING" | "SENT";
  attempts: number;
  lastError: string | null;
  createdAt: string;
  nextAttemptAt: string | null;
  sentAt: string | null;
  sentVia: "PAYMONGO_API" | "PAYMONGO_DASHBOARD" | "OTHER_TRANSFER" | null;
  providerRefundId: string | null;
  manualReference: string | null;
  handledBy: string | null;
};

export const payoutId = (n: number) => `0193b2c4-0000-7000-b000-${String(n).padStart(12, "0")}`;
export const refundId = (n: number) => `0193b2c4-0000-7000-c000-${String(n).padStart(12, "0")}`;
const ago = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000).toISOString();
const MONDAY = "2026-11-16T01:00:00.000Z"; // 9:00 AM in Manila
const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export const payout = (n: number, store: string, reference: string, amountCentavos: number, more: Partial<Payout> = {}): Payout => ({
  id: payoutId(n),
  reference,
  status: "PROCESSING",
  store,
  amountCentavos,
  orders: 21,
  method: "GCASH",
  bankName: null,
  accountName: "Carlo M. Reyes",
  accountNumber: "+639171234567",
  accountChanged: false,
  createdAt: MONDAY,
  paidAt: null,
  transferReference: null,
  failureReason: null,
  handledBy: null,
  ...more
});

/** Figma's four payouts in progress (made Monday at 9:00 AM), one failed and one paid. */
export const figmaPayouts = (): Payout[] => [
  payout(1, "SoundCraft Audio", "PO-2026-1116-K4Q2", 12_198_000),
  payout(2, "Glow Lab", "PO-2026-1116-7HTM", 10_089_000, { orders: 18, method: "BANK", bankName: "BPI", accountName: "Beatriz Santos", accountNumber: "1234562291" }),
  payout(3, "Hearth & Home", "PO-2026-1116-XR8C", 9_367_000, { orders: 17, accountChanged: true, accountNumber: "+639170000032" }),
  payout(4, "Peak Outdoors", "PO-2026-1116-B2NW", 10_640_000, { orders: 19, accountName: "Jon Cruz", accountNumber: "+639175550815" }),
  payout(5, "Urban Threads PH", "PO-2026-1109-QQ71", 4_250_000, { status: "FAILED", orders: 1, createdAt: "2026-11-09T01:00:00.000Z", failureReason: "The GCash account is closed", handledBy: "Fe Finance" }),
  payout(6, "SoundCraft Audio", "PO-2026-1109-M3ZX", 8_730_000, { status: "PAID", createdAt: "2026-11-09T01:00:00.000Z", paidAt: "2026-11-09T06:20:00.000Z", transferReference: "GCASH 9012 3456 7890", handledBy: "Fe Finance" })
];

export const UNRECORDED_ID = "ref_2Q9xKp7Lm3Nf8Rt";
export const refund = (n: number, order: string, amountCentavos: number, more: Partial<Refund> = {}): Refund => ({
  id: refundId(n),
  order,
  buyer: { name: `Buyer ${n}`, email: `buyer${n}@example.com` },
  store: "Sol & Co.",
  amountCentavos,
  reason: "PACKAGE_CANCELLED",
  paymentMethod: "GCASH",
  status: "FAILED",
  attempts: 72,
  lastError: "Insufficient balance",
  createdAt: "2026-11-13T04:00:00.000Z",
  nextAttemptAt: null,
  sentAt: null,
  sentVia: null,
  providerRefundId: null,
  manualReference: null,
  handledBy: null,
  ...more
});
/** Figma's two refunds that need a person, one that's retried and three sent ones (each a different way). */
export const figmaRefunds = (): Refund[] => [
  refund(1, "VD-21458", 54_900, { buyer: { name: "Maria Santos", email: "maria.santos@example.com" } }),
  refund(2, "VD-21447", 754_800, {
    buyer: { name: "Paolo Reyes", email: "paolo.r@example.com" },
    store: null,
    reason: "DUPLICATE_PAYMENT",
    paymentMethod: "MAYA",
    createdAt: "2026-11-14T04:00:00.000Z",
    attempts: 3,
    lastError: `PayMongo shows a refund we didn't record (${UNRECORDED_ID}): check it, then close this by hand`
  }),
  refund(3, "VD-21502", 120_000, { status: "PENDING", attempts: 4, paymentMethod: "CARD", reason: "LATE_PAYMENT_SOLD_OUT", store: null, nextAttemptAt: new Date(NOW.getTime() + 40 * 60_000).toISOString(), createdAt: ago(5) }),
  refund(4, "VD-21300", 30_000, { status: "SENT", attempts: 1, lastError: null, sentAt: ago(4), sentVia: "PAYMONGO_API", providerRefundId: "ref_api123456" }),
  refund(5, "VD-21299", 31_000, { status: "SENT", lastError: null, sentAt: ago(28), sentVia: "PAYMONGO_DASHBOARD", providerRefundId: "ref_dash123456", handledBy: "Fe Finance" }),
  refund(6, "VD-21298", 32_000, { status: "SENT", lastError: null, sentAt: ago(80), sentVia: "OTHER_TRANSFER", manualReference: "GCASH 5566", handledBy: "Fe Finance" })
];

const PAGE_SIZE = 20;
const PAYOUT_TAB: Record<string, Payout["status"]> = { in_progress: "PROCESSING", failed: "FAILED", paid: "PAID" };
const REFUND_TAB: Record<string, Refund["status"]> = { needs_person: "FAILED", retrying: "PENDING", sent: "SENT" };
const conflict = (reason: string, message: string) => err("CONFLICT", message, { details: { reason } });
const NOT_PROCESSING = conflict("not_processing", "This payout isn't in progress any more (it was marked paid or failed). Reload to see it.");
const paged = <T, V>(found: T[], page: number, view: (x: T) => V) => ({
  items: found.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map(view),
  page,
  pageSize: PAGE_SIZE,
  totalItems: found.length,
  totalPages: Math.ceil(found.length / PAGE_SIZE)
});

export async function fakeMoney(page: Page, { payouts = figmaPayouts(), refunds = figmaRefunds(), ...admin }: { payouts?: Payout[]; refunds?: Refund[] } & Parameters<typeof fakeAdmin>[1] = {}) {
  const base = await fakeAdmin(page, { roles: ["FINANCE"], ...admin });
  const s = Object.assign(base, {
    payouts,
    refunds,
    /** What PayMongo answers "Try again now" with: null sends it, words refuse it. */
    refusal: null as string | null,
    /** The refunds PayMongo shows on the payments (id → amount). */
    atPayMongo: { [UNRECORDED_ID]: 754_800 } as Record<string, number>,
    /** What the decisions sent: ["paid", "PO-…", "GCASH 9012"]. */
    decisions: [] as unknown[][],
    /** The lists asked for: "payouts paid q=glow page=2". */
    lists: [] as string[]
  });
  const finance = { role: "FINANCE" } as const;
  const asked = (list: string, query: URLSearchParams, firstTab: string) => {
    const [tab, q, pageNo] = [query.get("tab") ?? firstTab, query.get("q") ?? "", Number(query.get("page") ?? "1")];
    s.lists.push([list, tab, q && `q=${q}`, pageNo > 1 && `page=${pageNo}`].filter(Boolean).join(" "));
    return { tab, q, pageNo };
  };

  // Like the API: the list never has the bank, the account's name or its full number.
  const payoutView = (p: Payout) => ({
    id: p.id,
    reference: p.reference,
    status: p.status,
    store: { id: payoutId(9000), name: p.store, slug: slug(p.store) },
    amountCentavos: p.amountCentavos,
    orders: p.orders,
    method: p.method,
    accountLast4: p.accountNumber.slice(-4),
    accountChanged: p.status === "PROCESSING" && p.accountChanged,
    createdAt: p.createdAt,
    paidAt: p.paidAt,
    transferReference: p.transferReference,
    failureReason: p.failureReason,
    handledBy: p.handledBy
  });
  await s.on("GET", /^\/payouts$/, finance, (r, { query }) => {
    const { tab, q, pageNo } = asked("payouts", query, "in_progress");
    const found = s.payouts
      .filter((p) => p.status === PAYOUT_TAB[tab] && (!q || p.reference.includes(q.toUpperCase()) || p.store.toLowerCase().includes(q.toLowerCase())))
      .sort((a, b) => (tab === "in_progress" ? a.createdAt.localeCompare(b.createdAt) : (b.paidAt ?? b.createdAt).localeCompare(a.paidAt ?? a.createdAt)));
    const open = s.payouts.filter((p) => p.status === "PROCESSING");
    return json(r, 200, {
      ...paged(found, pageNo, payoutView),
      counts: { inProgress: open.length, failed: s.payouts.filter((p) => p.status === "FAILED").length, paid: s.payouts.filter((p) => p.status === "PAID").length },
      inProgressCentavos: open.reduce((sum, p) => sum + p.amountCentavos, 0),
      oldestInProgressAt: open.map((p) => p.createdAt).sort()[0] ?? null,
      paidThisWeek: { centavos: s.payouts.filter((p) => p.paidAt && p.paidAt >= "2026-11-15T16:00:00.000Z").reduce((sum, p) => sum + p.amountCentavos, 0), change: 6.4 },
      failedThisMonth: s.payouts.filter((p) => p.status === "FAILED").length
    });
  });
  const findPayout = (id: string | undefined) => s.payouts.find((p) => p.id === id);
  await s.on("POST", /^\/payouts\/([^/]+)\/account$/, finance, (r, { params }) => {
    const p = findPayout(params[0]);
    if (!p) return json(r, 404, err("NOT_FOUND", "This payout doesn't exist."));
    if (p.status !== "PROCESSING") return json(r, 409, NOT_PROCESSING);
    if (p.accountChanged) {
      return json(r, 409, conflict("account_changed", "The seller changed their payout account after this payout was made. Don't transfer: mark it failed, and it's paid again to the new account once Support has checked it."));
    }
    return json(r, 200, { account: { method: p.method, bankName: p.bankName, accountName: p.accountName, accountNumber: p.accountNumber } });
  });
  await s.on("POST", /^\/payouts\/([^/]+)\/(paid|failed)$/, finance, (r, { params, body }) => {
    const p = findPayout(params[0]);
    const paid = params[1] === "paid";
    const given = String((paid ? body.transferReference : body.reason) ?? "").trim();
    if (paid && !/^[A-Za-z0-9][A-Za-z0-9 ./#-]{3,99}$/.test(given)) return json(r, 400, invalid("transferReference", "Use letters, numbers, spaces and - / . # only"));
    if (!paid && given.length < 10) return json(r, 400, invalid("reason", "Say why the transfer failed (10 characters or more)"));
    if (!p) return json(r, 404, err("NOT_FOUND", "This payout doesn't exist."));
    if (p.status !== "PROCESSING") return json(r, 409, NOT_PROCESSING);
    if (!s.confirmed) return json(r, 403, REAUTH);
    s.decisions.push([params[1], p.reference, given]);
    Object.assign(p, paid ? { status: "PAID", paidAt: NOW.toISOString(), transferReference: given } : { status: "FAILED", failureReason: given }, { handledBy: ADMIN_NAME });
    return json(r, 200, { payout: payoutView(p) });
  });

  const refundView = ({ order, ...x }: Refund) => ({ ...x, order: { id: refundId(9000), number: order } });
  await s.on("GET", /^\/refunds$/, finance, (r, { query }) => {
    const { tab, q, pageNo } = asked("refunds", query, "needs_person");
    const number = /^(?:VD-?)?(\d{1,9})$/i.exec(q)?.[1];
    const found = s.refunds
      .filter((x) => x.status === REFUND_TAB[tab] && (!q || (number ? x.order === `VD-${number}` : x.buyer.email.includes(q.toLowerCase()))))
      .sort((a, b) => (tab === "sent" ? (b.sentAt ?? "").localeCompare(a.sentAt ?? "") : a.createdAt.localeCompare(b.createdAt)));
    const count = (status: Refund["status"]) => s.refunds.filter((x) => x.status === status).length;
    return json(r, 200, { ...paged(found, pageNo, refundView), counts: { needsPerson: count("FAILED"), retrying: count("PENDING"), sent: count("SENT") } });
  });
  const SENT = conflict("already_sent", "This refund was already sent. Reload to see it.");
  const sent = (x: Refund, more: Partial<Refund>) => Object.assign(x, { status: "SENT", sentAt: NOW.toISOString(), lastError: null, nextAttemptAt: null }, more);
  await s.on("POST", /^\/refunds\/([^/]+)\/retry$/, finance, (r, { params }) => {
    const x = s.refunds.find((y) => y.id === params[0]);
    if (!x) return json(r, 404, err("NOT_FOUND", "This refund doesn't exist."));
    if (x.status === "SENT") return json(r, 409, SENT);
    if (!s.confirmed) return json(r, 403, REAUTH);
    if (s.atPayMongo[UNRECORDED_ID] === x.amountCentavos) {
      return json(r, 409, conflict("unrecorded_refund", "PayMongo shows a refund on this payment that we never recorded (maybe made in PayMongo's dashboard). If it's this one, use Mark as refunded with its id instead."));
    }
    s.decisions.push(["retry", x.order]);
    x.attempts++;
    if (s.refusal) x.lastError = s.refusal;
    else sent(x, { sentVia: "PAYMONGO_API", providerRefundId: "ref_again123456" });
    return json(r, 200, { result: s.refusal ? "still_failing" : "sent", refund: refundView(x) });
  });
  await s.on("POST", /^\/refunds\/([^/]+)\/refunded$/, finance, (r, { params, body }) => {
    const x = s.refunds.find((y) => y.id === params[0]);
    if (!x) return json(r, 404, err("NOT_FOUND", "This refund doesn't exist."));
    if (x.status === "SENT") return json(r, 409, SENT);
    if (x.status !== "FAILED") return json(r, 409, conflict("not_failed", "This refund is still being retried automatically. Wait until it needs a person, or use Try again now."));
    if (!s.confirmed) return json(r, 403, REAUTH);
    if (body.via === "PAYMONGO_DASHBOARD") {
      const id = String(body.providerRefundId);
      const amount = s.atPayMongo[id];
      if (amount === undefined) return json(r, 400, invalid("providerRefundId", `PayMongo has no refund ${id} on this order's payment.`));
      if (amount !== x.amountCentavos) return json(r, 400, invalid("providerRefundId", `That refund is ₱${(amount / 100).toLocaleString("en-PH")}; this one is ₱${(x.amountCentavos / 100).toLocaleString("en-PH")}.`));
      sent(x, { sentVia: "PAYMONGO_DASHBOARD", providerRefundId: id, handledBy: ADMIN_NAME });
    } else sent(x, { sentVia: "OTHER_TRANSFER", manualReference: String(body.reference), handledBy: ADMIN_NAME });
    s.decisions.push(["refunded", x.order, body]);
    return json(r, 200, { refund: refundView(x) });
  });
  return s;
}
