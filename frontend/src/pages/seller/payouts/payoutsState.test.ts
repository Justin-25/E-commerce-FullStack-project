import { describe, expect, it } from "vitest";
import {
  accountView,
  availableNote,
  feesText,
  monthName,
  parsePage,
  payoutDetail,
  payoutsHref,
  payoutStatus,
  previousMonth,
  requestedText,
  requestText,
  scheduleRule,
  statCards,
  statementMonths,
  type PayoutAccountView,
  type PayoutRow,
  type SellerPayouts
} from "./payoutsState";

// Times are mid-day or 9:00 AM Manila (01:00 UTC), so they're the same calendar days on this PC and on CI (UTC).
const GCASH: PayoutAccountView = { method: "GCASH", bankName: null, accountName: "Maria Santos", last4: "0142", verified: true, verifiedAt: "2026-11-03T04:00:00.000Z" };
const stats = (over: Partial<SellerPayouts> = {}): Pick<SellerPayouts, "available" | "waiting" | "paidThisMonth" | "cannotRequest"> => ({
  available: { centavos: 4_892_000 },
  waiting: { centavos: 3_144_000, orders: 14 },
  paidThisMonth: { month: "2026-11", centavos: 19_456_000, previousCentavos: 17_371_400, change: 12 },
  cannotRequest: null,
  ...over
});
const row = (over: Partial<PayoutRow> = {}): PayoutRow => ({
  id: "p1",
  reference: "PO-2026-1117-K4Q2",
  status: "PROCESSING",
  createdAt: "2026-11-17T01:00:00.000Z",
  paidAt: null,
  transferReference: null,
  failureReason: null,
  orders: 21,
  grossCentavos: 12_840_000,
  feesCentavos: 642_000,
  amountCentavos: 12_198_000,
  method: "GCASH",
  accountLast4: "0142",
  ...over
});

describe("the payouts page", () => {
  it("reads the history's page from the address, and leaves page 1 out of links", () => {
    expect(parsePage(new URLSearchParams("page=3"))).toBe(3);
    expect(parsePage(new URLSearchParams("page=0"))).toBe(1);
    expect(parsePage(new URLSearchParams("page=abc"))).toBe(1);
    expect(parsePage(new URLSearchParams("page=999"))).toBe(50);
    expect(payoutsHref(1)).toBe("/seller/payouts");
    expect(payoutsHref(2)).toBe("/seller/payouts?page=2");
  });

  it("names the API's months, across a new year too", () => {
    expect(monthName("2026-11")).toBe("November");
    expect(monthName("2026-11", true)).toBe("November 2026");
    expect(previousMonth("2026-11")).toBe("2026-10");
    expect(previousMonth("2027-01")).toBe("2026-12");
  });

  it("shows Figma's three cards, without the 'released today' badge the API has no number for", () => {
    expect(statCards(stats())).toEqual([
      { key: "available", label: "Available now", value: "₱48,920", badge: null, note: "Ready to pay out", badgeSuffix: null },
      { key: "waiting", label: "Waiting", value: "₱31,440", badge: { label: "14 orders", variant: "success" }, note: "released 7 days after delivery", badgeSuffix: null },
      { key: "paid", label: "Paid out in November", value: "₱194,560", badge: { label: "+12%", variant: "success" }, note: "vs October", badgeSuffix: null }
    ]);
    const quiet = statCards(stats({ waiting: { centavos: 0, orders: 0 }, paidThisMonth: { month: "2027-01", centavos: 0, previousCentavos: 0, change: null } }));
    expect(quiet[1]).toMatchObject({ badge: null, note: "No orders waiting" });
    expect(quiet[2]).toMatchObject({ label: "Paid out in January", badge: null, note: "Nothing paid out in December" });
    expect(statCards(stats({ waiting: { centavos: 80_000, orders: 1 } }))[1]?.badge?.label).toBe("1 order");
  });

  it("says under 'Available now' why a payout can't be requested", () => {
    const below = { reason: "below_minimum" as const, message: "Payouts start from ₱100 available." };
    expect(availableNote({ available: { centavos: 0 }, cannotRequest: below })).toBe("Nothing to pay out yet");
    expect(availableNote({ available: { centavos: 5_000 }, cannotRequest: below })).toBe("Payouts start from ₱100 available.");
    const busy = { reason: "in_progress" as const, message: "A payout is already on its way. You can request the next one once it's paid." };
    expect(availableNote({ available: { centavos: 900_000 }, cannotRequest: busy })).toBe(busy.message);
  });

  it("shows the payout account like Figma: verified, being checked, or none yet", () => {
    expect(accountView(GCASH)).toMatchObject({
      tone: "ok",
      title: "GCash •••• 0142",
      detail: "Verified Nov 3, 2026 · automatic payouts every Monday",
      badge: { label: "Verified", variant: "success" },
      action: { label: "Change", icon: "pencil" }
    });
    expect(accountView({ ...GCASH, method: "BANK", bankName: "BDO Unibank", last4: "7890", verified: false, verifiedAt: null })).toMatchObject({
      tone: "warn",
      title: "BDO Unibank •••• 7890",
      badge: { label: "Being checked", variant: "warning" }
    });
    expect(accountView(null)).toMatchObject({ title: "No payout account yet", badge: null, action: { label: "Add account", primary: true } });
  });

  it("gives the next automatic payout's date in the schedule rule", () => {
    const rule = scheduleRule({ nextAutomaticAt: "2026-12-14T01:00:00.000Z", minimumCentavos: 10000 }, new Date("2026-12-12T04:00:00.000Z"));
    expect(rule).toBe("Paid every Monday at 9:00 AM from ₱100 (next: Dec 14), or request a payout any time.");
  });

  it("describes each payout: where it's going, the transfer's reference, or why it failed", () => {
    expect(payoutStatus(row())).toEqual({ label: "Processing", variant: "neutral" });
    expect(payoutDetail(row())).toBe("On its way to GCash •••• 0142");
    expect(payoutDetail(row({ method: "BANK", accountLast4: "7890" }))).toBe("On its way to bank account •••• 7890");
    const paid = row({ status: "PAID", paidAt: "2026-11-18T04:00:00.000Z", transferReference: "GCASH 9012 3456 7890" });
    expect(payoutStatus(paid)).toEqual({ label: "Paid", variant: "success" });
    expect(payoutDetail(paid)).toBe("Transfer ref GCASH 9012 3456 7890");
    const failed = row({ status: "FAILED", failureReason: "The account number was rejected." });
    expect(payoutStatus(failed)).toEqual({ label: "Failed", variant: "danger" });
    expect(payoutDetail(failed)).toBe("The account number was rejected. The money is back in your balance.");
    expect(payoutDetail(row({ status: "FAILED" }))).toBe("The transfer didn't go through. The money is back in your balance.");
    expect(feesText(642_000)).toBe("−₱6,420");
    expect(feesText(0)).toBe("₱0");
  });

  it("offers the last 12 Philippine months as statements, this one first", () => {
    const months = statementMonths(new Date("2026-12-12T04:00:00.000Z"));
    expect(months).toHaveLength(12);
    expect(months[0]).toEqual({ value: "2026-12", label: "December 2026 (so far)" });
    expect(months[1]).toEqual({ value: "2026-11", label: "November 2026" });
    expect(months[11]).toEqual({ value: "2026-01", label: "January 2026" });
    // 1:00 AM on Dec 1 in Manila is still Nov 30 in UTC: the menu follows Manila, like the API.
    expect(statementMonths(new Date("2026-11-30T17:00:00.000Z"))[0]?.value).toBe("2026-12");
  });

  it("asks before requesting a payout, then says where it went", () => {
    expect(requestText({ available: { centavos: 4_892_000 }, account: GCASH })).toEqual({
      title: "Request a payout of ₱48,920?",
      message: "We'll send everything available now to GCash •••• 0142. It usually arrives within 1–2 business days."
    });
    const bank = { ...GCASH, method: "BANK" as const, bankName: "BPI", last4: "7890" };
    expect(requestedText(row({ method: "BANK", accountLast4: "7890", amountCentavos: 4_892_000 }), bank)).toEqual({
      title: "₱48,920 is on its way",
      message: "Payout PO-2026-1117-K4Q2 is going to BPI •••• 7890. We've emailed you the details, and its status updates here once it's paid."
    });
  });
});
