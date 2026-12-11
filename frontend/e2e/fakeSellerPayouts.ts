import type { Page, Route } from "@playwright/test";
import { json } from "./fakeApi";
import { NOW } from "./fakeSellerOrders";

// Seller Center's payouts for the end-to-end tests, answered like the API (backend seller/payouts.service.ts):
// GET /seller/payouts?page=N (the balances, the account, the schedule and 20 payouts a page, newest first),
// POST /seller/payouts ("Request payout": refused in the API's order of reasons, one payout in progress at a time) and
// GET /seller/payouts/statement?month=YYYY-MM (a CSV). Shapes from openapi.yaml (SellerPayouts). The clock is fixed at
// NOW (Tuesday Nov 17, 3 PM in Manila): the next automatic payout is Monday Nov 23, 9:00 AM.

type Reason = "store_not_approved" | "no_account" | "account_not_verified" | "in_progress" | "below_minimum";
const REASON: Record<Reason, string> = {
  no_account: "Add a payout account first.",
  account_not_verified: "Your payout account is being checked. Payouts start once it's verified.",
  in_progress: "A payout is already on its way. You can request the next one once it's paid.",
  below_minimum: "Payouts start from ₱100 available.",
  store_not_approved: "Payouts start once your store is approved."
};

export type FakePayout = {
  id: string;
  reference: string;
  status: "PROCESSING" | "PAID" | "FAILED";
  createdAt: string;
  paidAt: string | null;
  transferReference: string | null;
  failureReason: string | null;
  orders: number;
  grossCentavos: number;
  feesCentavos: number;
  amountCentavos: number;
  method: "GCASH" | "BANK";
  accountLast4: string;
};
export type FakeAccount = { method: "GCASH" | "BANK"; bankName: string | null; accountName: string; last4: string; verified: boolean; verifiedAt: string | null };

const DAY = 24 * 60 * 60 * 1000;
const PAGE_SIZE = 20;
/** 9:00 AM in Manila (01:00 UTC), `weeks` before today (Figma's dates: Nov 10, Nov 3, Oct 27, requested payouts). */
const weeksAgo = (weeks: number) => new Date(Date.UTC(2026, 10, 17, 1) - weeks * 7 * DAY).toISOString();
const payoutId = (n: number) => `0193b2c4-0000-7000-9000-${String(n).padStart(12, "0")}`;
const paid = (n: number, reference: string, createdAt: string, transfer: string, orders: number, gross: number): FakePayout => {
  const fees = Math.round(gross * 0.05);
  return {
    id: payoutId(n),
    reference,
    status: "PAID",
    createdAt,
    paidAt: new Date(new Date(createdAt).getTime() + DAY).toISOString(),
    transferReference: transfer,
    failureReason: null,
    orders,
    grossCentavos: gross,
    feesCentavos: fees,
    amountCentavos: gross - fees,
    method: "GCASH",
    accountLast4: "0142"
  };
};

/** Figma's history (the processing one is what "Request payout" makes): Nov 10, Nov 3 and Oct 27, all paid. */
export const figmaPayouts = (): FakePayout[] => [
  paid(3, "PO-2026-1110-7HTM", weeksAgo(1), "GCASH 9012 3456 7890", 18, 10_620_000),
  paid(2, "PO-2026-1103-XR8C", weeksAgo(2), "GCASH 9012 1187 4402", 17, 9_860_000),
  paid(1, "PO-2026-1027-B2NW", weeksAgo(3), "GCASH 9011 8823 0915", 19, 11_200_000)
];

/** `n` more weekly payouts before Oct 27 (for the history's pages). */
export const olderPayouts = (n: number): FakePayout[] =>
  Array.from({ length: n }, (_, i) => paid(100 + i, `PO-OLD-${String(i + 1).padStart(4, "0")}`, weeksAgo(4 + i), `GCASH 9000 0000 ${String(i).padStart(4, "0")}`, 10, 5_000_000));

export const GCASH: FakeAccount = { method: "GCASH", bankName: null, accountName: "Maria Santos", last4: "0142", verified: true, verifiedAt: "2026-11-03T04:00:00.000Z" };

type Answer = "ok" | "fail" | "expired";

const BOM = String.fromCharCode(0xfeff);
const MONTH = /^20[0-9]{2}-(0[1-9]|1[0-2])$/;
const manilaMonth = (iso: string) => new Date(new Date(iso).getTime() + 8 * 60 * 60 * 1000).toISOString().slice(0, 7);

/**
 * `answers` (the page), `requests` ("Request payout") and `statements`: the next answers, in order ("fail" a 500,
 * "expired" a 401 that the sign-in refresh fixes); then "ok". `meanwhile`: a payout is requested from another tab just
 * before this one's request reaches the API (so it's refused: one payout in progress at a time).
 */
export async function fakeSellerPayouts(
  page: Page,
  {
    answers = [] as Answer[],
    requests = [] as Answer[],
    statements = [] as Answer[],
    payouts = figmaPayouts(),
    account = GCASH as FakeAccount | null,
    available = 4_892_000,
    waiting = { centavos: 3_144_000, orders: 14 },
    storeStatus = "APPROVED",
    previousMonthCentavos = 17_371_400,
    meanwhile = false
  } = {}
) {
  const s = {
    answers: [...answers],
    requestAnswers: [...requests],
    statementAnswers: [...statements],
    payouts,
    account,
    available,
    waiting,
    storeStatus,
    meanwhile,
    pages: [] as number[],
    requested: 0,
    months: [] as string[],
    refreshes: 0
  };
  const cannot = (): Reason | null => {
    if (s.storeStatus !== "APPROVED") return "store_not_approved";
    if (!s.account) return "no_account";
    if (!s.account.verified) return "account_not_verified";
    if (s.payouts.some((p) => p.status === "PROCESSING")) return "in_progress";
    if (s.available < 10_000) return "below_minimum";
    return null;
  };
  const view = (pageNo: number) => {
    const reason = cannot();
    const paidIn = (month: string) => s.payouts.filter((p) => p.status === "PAID" && p.paidAt && manilaMonth(p.paidAt) === month).reduce((t, p) => t + p.amountCentavos, 0);
    const now = paidIn("2026-11");
    // The API sums the whole of October; here it's given (₱173,714 by default, so November is +12%, like Figma).
    const before = previousMonthCentavos;
    return {
      available: { centavos: s.available },
      waiting: s.waiting,
      paidThisMonth: { month: "2026-11", centavos: now, previousCentavos: before, change: before > 0 ? Math.round(((now - before) / before) * 1000) / 10 : null },
      account: s.account,
      schedule: { nextAutomaticAt: "2026-11-23T01:00:00.000Z", minimumCentavos: 10_000 },
      canRequest: reason === null,
      cannotRequest: reason ? { reason, message: REASON[reason] } : null,
      history: {
        items: s.payouts.slice((pageNo - 1) * PAGE_SIZE, pageNo * PAGE_SIZE),
        page: pageNo,
        pageSize: PAGE_SIZE,
        totalItems: s.payouts.length,
        totalPages: Math.ceil(s.payouts.length / PAGE_SIZE)
      }
    };
  };
  /** Takes everything available (the API links every available ledger line to the new payout). */
  const makePayout = (reference: string, orders: number, gross: number) => {
    const p: FakePayout = {
      id: payoutId(500 + s.payouts.length),
      reference,
      status: "PROCESSING",
      createdAt: NOW.toISOString(),
      paidAt: null,
      transferReference: null,
      failureReason: null,
      orders,
      grossCentavos: gross,
      feesCentavos: gross - s.available,
      amountCentavos: s.available,
      method: s.account?.method ?? "GCASH",
      accountLast4: s.account?.last4 ?? "0000"
    };
    s.payouts = [p, ...s.payouts];
    s.available = 0;
  };
  const failed = (r: Route, answer: Answer | undefined) => {
    if (answer === "fail") return json(r, 500, { error: { code: "INTERNAL", message: "Something went wrong on our side. Please try again.", requestId: "e2e" } }).then(() => true);
    if (answer === "expired") return json(r, 401, { error: { code: "UNAUTHORIZED", message: "Please sign in to continue.", requestId: "e2e" } }).then(() => true);
    return Promise.resolve(false);
  };

  await page.route(
    (url) => url.pathname === "/api/v1/auth/refresh",
    (r) => {
      s.refreshes++;
      return json(r, 200, { ok: true });
    }
  );
  await page.route(
    (url) => url.pathname === "/api/v1/seller/payouts",
    async (r) => {
      const req = r.request();
      if (req.method() === "POST") {
        s.requested++;
        if (await failed(r, s.requestAnswers.shift())) return;
        if (s.meanwhile) {
          s.meanwhile = false;
          makePayout("PO-2026-1117-X7RQ", 9, 5_150_000);
        }
        const reason = cannot();
        if (reason) return json(r, 409, { error: { code: "CONFLICT", message: REASON[reason], requestId: "e2e", details: { reason } } });
        makePayout("PO-2026-1117-K4Q2", 9, 5_150_000);
        return json(r, 201, view(1));
      }
      const pageNo = Number(new URL(req.url()).searchParams.get("page") ?? "1");
      s.pages.push(pageNo);
      if (await failed(r, s.answers.shift())) return;
      if (!Number.isInteger(pageNo) || pageNo < 1 || pageNo > 50) return json(r, 400, { error: { code: "VALIDATION_ERROR", message: "Some fields are invalid", requestId: "e2e", fields: [{ path: "page", message: "Only the first 50 pages are available" }] } });
      return json(r, 200, view(pageNo));
    }
  );
  await page.route(
    (url) => url.pathname === "/api/v1/seller/payouts/statement",
    async (r) => {
      const month = new URL(r.request().url()).searchParams.get("month") ?? "";
      s.months.push(month);
      if (await failed(r, s.statementAnswers.shift())) return;
      if (!MONTH.test(month)) return json(r, 400, { error: { code: "VALIDATION_ERROR", message: "Some fields are invalid", requestId: "e2e", fields: [{ path: "month", message: "Choose a month like 2026-11" }] } });
      return r.fulfill({
        status: 200,
        headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="vendora-statement-${month}.csv"` },
        body: `${BOM}Date (PH time),Type,Order,Description,Amount (PHP),Available from (PH time),Payout,Payout status\n${month}-05 14:02,Sale,VD-21301,AuraSound Pro × 1,4999,${month}-15 09:00,,\n`
      });
    }
  );
  return s;
}
