import { describe, expect, it } from "vitest";
import {
  accountMethod,
  ACCOUNT_CHANGED_REASON,
  checkNote,
  checkReason,
  checkReference,
  checkRefundId,
  isUnrecorded,
  lastErrorText,
  needPersonText,
  needPersonTitle,
  payoutAccountText,
  payoutOutcome,
  payoutsEmptyText,
  payoutsHref,
  payoutStats,
  refundsEmptyText,
  refundsHref,
  refundWhat,
  refundWhen,
  sentText,
  spacedNumber,
  unrecordedId,
  type PayoutRow,
  type RefundRow
} from "./moneyState";

const payout = (over: Partial<PayoutRow> = {}): PayoutRow => ({
  id: "p1",
  reference: "PO-2026-1124-K4Q2",
  status: "PROCESSING",
  store: { id: "s1", name: "SoundCraft Audio", slug: "soundcraft-audio" },
  amountCentavos: 12_198_000,
  orders: 21,
  method: "GCASH",
  accountLast4: "4567",
  accountChanged: false,
  createdAt: "2026-11-24T01:00:00.000Z",
  paidAt: null,
  transferReference: null,
  failureReason: null,
  handledBy: null,
  ...over
});
const refund = (over: Partial<RefundRow> = {}): RefundRow => ({
  id: "r1",
  order: { id: "o1", number: "VD-21458" },
  buyer: { name: "Maria Santos", email: "maria@example.com" },
  store: "Sol & Co.",
  amountCentavos: 54_900,
  reason: "PACKAGE_CANCELLED",
  paymentMethod: "GCASH",
  status: "FAILED",
  attempts: 72,
  lastError: "Insufficient balance",
  createdAt: "2026-11-20T04:00:00.000Z",
  nextAttemptAt: null,
  sentAt: null,
  sentVia: null,
  providerRefundId: null,
  manualReference: null,
  handledBy: null,
  ...over
});
const UNRECORDED = "PayMongo shows a refund we didn't record (ref_2Q9xKp7Lm3Nf8Rt): check it, then close this by hand";

describe("the addresses", () => {
  it("each page opens on its first tab", () => {
    expect(payoutsHref({ tab: "in_progress", q: "", page: 1 })).toBe("/admin/money/payouts");
    expect(payoutsHref({ tab: "paid", q: "glow", page: 2 })).toBe("/admin/money/payouts?tab=paid&q=glow&page=2");
    expect(refundsHref({ tab: "needs_person", q: "", page: 1 })).toBe("/admin/money/refunds");
    expect(refundsHref({ tab: "sent", q: "VD-21458", page: 1 })).toBe("/admin/money/refunds?tab=sent&q=VD-21458");
  });
  it("says how many refunds need a person, when any do", () => {
    expect([needPersonText(undefined), needPersonText(0), needPersonText(1), needPersonText(2)]).toEqual([undefined, undefined, " (1 needs a person)", " (2 need a person)"]);
    expect([needPersonTitle(1), needPersonTitle(2)]).toEqual(["1 refund needs a person", "2 refunds need a person"]);
  });
});

describe("payouts", () => {
  const data = { counts: { inProgress: 41, failed: 2, paid: 1286 }, inProgressCentavos: 128_460_000, oldestInProgressAt: "2026-11-16T01:00:00.000Z", paidThisWeek: { centavos: 211_845_000, change: 6.4 }, failedThisMonth: 2 };

  it("the three cards", () => {
    const [transfer, paid, failed] = payoutStats(data);
    expect(transfer).toMatchObject({ label: "To transfer", value: "₱1,284,600", badge: { label: "41 payouts" } });
    expect(transfer?.note).toMatch(/^oldest made Nov 16/);
    expect(paid).toMatchObject({ value: "₱2,118,450", badge: { label: "+6.4%", variant: "success" }, note: "vs the same days last week" });
    expect(failed).toMatchObject({ value: "2", note: "Their money is back with the sellers" });
  });
  it("the three cards with nothing yet", () => {
    const [transfer, paid, failed] = payoutStats({ counts: { inProgress: 0, failed: 0, paid: 0 }, inProgressCentavos: 0, oldestInProgressAt: null, paidThisWeek: { centavos: 0, change: null }, failedThisMonth: 0 });
    expect(transfer).toMatchObject({ value: "₱0", badge: { label: "0 payouts" }, note: "Nothing is waiting" });
    expect(paid).toMatchObject({ badge: null, note: "Nothing was paid in the same days last week" });
    expect(failed).toMatchObject({ value: "0", note: "None so far" });
  });

  it("the account: masked in the list, in full once it's shown", () => {
    expect([payoutAccountText(payout()), payoutAccountText(payout({ method: "BANK", accountLast4: "2291" }))]).toEqual(["GCash •••• 4567", "Bank •••• 2291"]);
    expect([accountMethod({ method: "GCASH", bankName: null }), accountMethod({ method: "BANK", bankName: "BPI" })]).toEqual(["GCash", "BPI"]);
    expect([spacedNumber("+639171234567"), spacedNumber("1234567890")]).toEqual(["+63 917 123 4567", "1234567890"]);
  });

  it("what happened to a paid or failed one", () => {
    const paid = payoutOutcome(payout({ status: "PAID", transferReference: "GCASH 9012", paidAt: "2026-11-24T06:00:00.000Z", handledBy: "Fe Finance" }));
    expect(paid.title).toBe("GCASH 9012");
    expect(paid.detail).toMatch(/Nov 24.* · by Fe Finance$/);
    expect(payoutOutcome(payout({ status: "FAILED", failureReason: "The GCash account is closed", handledBy: "Fe Finance" }))).toEqual({ title: "The GCash account is closed", detail: "Marked by Fe Finance · money back with the seller" });
    expect(payoutOutcome(payout({ status: "FAILED", failureReason: "Closed account" })).detail).toBe("money back with the seller");
  });

  it("checks the forms with the API's rules", () => {
    expect([checkReference("GCASH 9012 3456 7890"), checkReference(" abc "), checkReference("<script>"), checkReference("x".repeat(101))]).toEqual([
      undefined,
      "Enter the transfer's reference number (4 characters or more)",
      "Use letters, numbers, spaces and - / . # only",
      "Use 100 characters or fewer"
    ]);
    expect([checkReason("The GCash account is closed"), checkReason("closed   "), checkReason("x".repeat(256))]).toEqual([undefined, "Say why the transfer failed (10 characters or more)", "Use 255 characters or fewer"]);
    expect(checkReason(ACCOUNT_CHANGED_REASON)).toBeUndefined();
  });

  it("empty lists say why", () => {
    expect(payoutsEmptyText({ tab: "in_progress", q: "", page: 1 }).title).toBe("Nothing to transfer");
    expect(payoutsEmptyText({ tab: "paid", q: "zzz", page: 1 })).toEqual({ title: "No payouts match “zzz”", message: "Searched references and store names in Paid." });
    expect(refundsEmptyText({ tab: "needs_person", q: "", page: 1 }).title).toBe("No refund needs a person");
    expect(refundsEmptyText({ tab: "sent", q: "zzz", page: 1 }).message).toBe("Searched order numbers and buyers' emails in Sent.");
  });
});

describe("refunds", () => {
  it("what is refunded, and why", () => {
    expect([refundWhen(refund()), refundWhat(refund())]).toEqual(["Cancelled Nov 20", { title: "Cancelled package", detail: "Sol & Co. · GCash" }]);
    const twice = refund({ reason: "DUPLICATE_PAYMENT", store: null, paymentMethod: "MAYA" });
    expect([refundWhen(twice), refundWhat(twice)]).toEqual(["Paid twice Nov 20", { title: "Second payment", detail: "Whole payment · Maya" }]);
    const late = refund({ reason: "LATE_PAYMENT_SOLD_OUT", store: null, paymentMethod: "CARD" });
    expect([refundWhen(late), refundWhat(late)]).toEqual(["Paid late Nov 20", { title: "Paid after it sold out", detail: "Whole payment · Card" }]);
  });

  it("the last error, with the tries and the next one", () => {
    const now = new Date("2026-11-20T04:30:00.000Z");
    expect(lastErrorText(refund(), now)).toEqual({ title: "Insufficient balance", detail: "72 tries" });
    const retrying = lastErrorText(refund({ status: "PENDING", attempts: 1, nextAttemptAt: "2026-11-20T05:00:00.000Z" }), now);
    expect(retrying.title).toBe("Insufficient balance");
    expect(retrying.detail).toMatch(/^1 try · next try today, /);
    expect(lastErrorText(refund({ status: "PENDING", attempts: 0, lastError: null, nextAttemptAt: "2026-11-20T04:00:00.000Z" }), now)).toEqual({ title: "Not tried yet", detail: "next try in a few minutes" });
  });

  it("a refund PayMongo shows but we never recorded: its id is filled in, unless there are several", () => {
    const r = refund({ lastError: UNRECORDED });
    expect([isUnrecorded(r), isUnrecorded(refund()), isUnrecorded(refund({ lastError: null }))]).toEqual([true, false, false]);
    expect(lastErrorText(r)).toEqual({ title: "PayMongo shows a refund we didn't record", detail: "ref_2Q9xKp7Lm3Nf8Rt" });
    expect([unrecordedId(r), unrecordedId(refund()), unrecordedId(refund({ lastError: UNRECORDED.replace("Rt)", "Rt, ref_another1)") }))]).toEqual(["ref_2Q9xKp7Lm3Nf8Rt", "", ""]);
  });

  it("how a sent one went back", () => {
    const at = { sentAt: "2026-11-21T04:00:00.000Z" };
    expect(sentText(refund({ ...at, sentVia: "PAYMONGO_API", providerRefundId: "ref_1" })).title).toBe("By PayMongo");
    expect(sentText(refund({ ...at, sentVia: "PAYMONGO_DASHBOARD", providerRefundId: "ref_abc123", handledBy: "Fe Finance" }))).toMatchObject({ title: "In PayMongo's dashboard · ref_abc123", detail: expect.stringMatching(/by Fe Finance$/) });
    expect(sentText(refund({ ...at, sentVia: "OTHER_TRANSFER", manualReference: "GCASH 55" })).title).toBe("Another transfer · GCASH 55");
  });

  it("checks the forms with the API's rules", () => {
    expect([checkRefundId("ref_2Q9xKp7Lm3Nf8Rt"), checkRefundId(""), checkRefundId("pay_123456789")]).toEqual([undefined, "Enter PayMongo's refund id", "PayMongo refund ids look like ref_ followed by letters and numbers"]);
    expect([checkNote(""), checkNote("x".repeat(256))]).toEqual([undefined, "Use 255 characters or fewer"]);
  });
});
