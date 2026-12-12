import { describe, expect, it } from "vitest";
import { chartSummary, flagDetail, flagTone, orderBars, periodText, statCards, waitingRows, type AdminDashboard } from "./adminDashboardState";

const NOW = new Date("2026-11-17T07:00:00.000Z"); // Tuesday Nov 17, 3 PM in Manila
const waiting: AdminDashboard["waiting"] = {
  applications: 12,
  oldestApplicationAt: "2026-11-15T04:40:00.000Z",
  changesRequested: 3,
  payoutAccountsToCheck: 3,
  flaggedListings: 23,
  refundsNeedingAPerson: 2,
  refundsRetrying: 4,
  payoutsInProgress: 41,
  payoutsInProgressCentavos: 128_460_000
};
const NONE: AdminDashboard["waiting"] = { applications: 0, oldestApplicationAt: null, changesRequested: 0, payoutAccountsToCheck: 0, flaggedListings: 0, refundsNeedingAPerson: 0, refundsRetrying: 0, payoutsInProgress: 0, payoutsInProgressCentavos: 0 };

describe("the month so far", () => {
  it("is named by its Philippine days", () => {
    expect(periodText("2026-11", NOW)).toBe("November 1–17");
    // 11 PM UTC on Nov 30 is already Dec 1 in Manila.
    expect(periodText("2026-12", new Date("2026-11-30T23:00:00.000Z"))).toBe("December 1");
  });

  it("is compared with the same days of last month, never past its end", () => {
    const at = (month: string, now: string) => statCards({ month, sales: { gmvCentavos: 100, previousCentavos: 100, change: 0 }, orders: { count: 1, previous: 1, change: 0 }, waiting: NONE }, new Date(now))[0]?.note;
    expect(at("2026-11", "2026-11-17T07:00:00.000Z")).toBe("vs Oct 1–17");
    expect(at("2026-12", "2026-12-31T07:00:00.000Z")).toBe("vs Nov 1–30");
    expect(at("2027-01", "2027-01-01T07:00:00.000Z")).toBe("vs Dec 1");
    expect(at("2027-03", "2027-03-31T07:00:00.000Z")).toBe("vs Feb 1–28");
  });
});

describe("stat cards", () => {
  const cards = (over: Partial<Pick<AdminDashboard, "sales" | "orders" | "waiting">> = {}) =>
    statCards({ month: "2026-11", sales: { gmvCentavos: 1_240_000_000, previousCentavos: 1_129_326_000, change: 9.8 }, orders: { count: 8214, previous: 7742, change: 6.1 }, waiting, ...over }, NOW).map((c) => [c.value, c.badge?.label ?? null, c.note]);

  it("say what Figma says", () => {
    expect(cards()).toEqual([
      ["₱12.4M", "+9.8%", "vs Oct 1–17"],
      ["8,214", "+6.1%", "vs Oct 1–17"],
      ["12", "3 asked to change", "oldest waiting 2 days"],
      ["2", "4 retrying", "PayMongo refused 3 days"]
    ]);
  });

  it("a small or new marketplace: full amounts, nothing to compare with, nobody waiting", () => {
    expect(cards({ sales: { gmvCentavos: 5_423_050, previousCentavos: 0, change: null }, orders: { count: 3, previous: 0, change: null }, waiting: NONE })).toEqual([
      ["₱54,230.50", null, "No sales on Oct 1–17"],
      ["3", null, "No orders on Oct 1–17"],
      ["0", null, "Nobody is waiting"],
      ["0", null, "All refunds went through"]
    ]);
    expect(cards({ waiting: { ...NONE, refundsRetrying: 1 } })[3]).toEqual(["0", "1 retrying", "sent again every hour"]);
  });
});

describe("orders per day", () => {
  it("draws each day against the best one; today is the last bar", () => {
    const bars = orderBars([
      { day: "2026-11-15", orders: 0 },
      { day: "2026-11-16", orders: 4 },
      { day: "2026-11-17", orders: 1 }
    ]);
    expect(bars.map((b) => [b.label, b.heightPct, b.amount, b.today])).toEqual([
      ["15", 0, "0 orders", false],
      ["16", 100, "4 orders", false],
      ["17", 25, "1 order", true]
    ]);
    expect(bars[2]?.fullLabel).toBe("Tuesday, Nov 17");
    expect(orderBars([{ day: "2026-11-17", orders: 0 }])[0]?.heightPct).toBe(0);
  });

  it("names the days it covers, also across two months", () => {
    const days = (from: string, to: string) => [from, to].map((day) => ({ day, orders: 1 }));
    expect(chartSummary(days("2026-11-04", "2026-11-17"))).toBe("November 4–17 · today highlighted");
    expect(chartSummary(days("2026-11-28", "2026-12-11"))).toBe("Nov 28 – Dec 11 · today highlighted");
    expect(chartSummary([])).toBe("");
  });
});

describe("waiting for a person", () => {
  it("lists what waits, who does it and where", () => {
    expect(waitingRows(waiting, NOW.getTime()).map((r) => [r.title, r.detail, r.role, r.action.href])).toEqual([
      ["12 seller applications", "The oldest has waited 2 days", "SUPPORT", "/admin/approvals"],
      ["3 payout accounts to check", "Changed by approved sellers; payouts wait until verified", "SUPPORT", "/admin/approvals?tab=payout_accounts"],
      ["2 refunds need a person", "PayMongo refused them for 3 days", "FINANCE", "/admin/money/refunds"],
      ["41 payouts in progress", "₱1,284,600 on its way to sellers", "FINANCE", "/admin/money/payouts"]
    ]);
  });

  it("uses the singular for one, and nothing for none", () => {
    const one = { ...NONE, applications: 1, oldestApplicationAt: "2026-11-17T06:30:00.000Z", payoutAccountsToCheck: 1, refundsNeedingAPerson: 1, payoutsInProgress: 1, payoutsInProgressCentavos: 100 };
    expect(waitingRows(one, NOW.getTime()).map((r) => `${r.title} / ${r.detail}`)).toEqual([
      "1 seller application / The oldest has waited 30 minutes",
      "1 payout account to check / Changed by approved sellers; payouts wait until verified",
      "1 refund needs a person / PayMongo refused it for 3 days",
      "1 payout in progress / ₱1 on its way to sellers"
    ]);
    expect(waitingRows(NONE, NOW.getTime())).toEqual([]);
  });
});

it("flagged listings say who flagged them and why, even for a reason added later", () => {
  const flag = (source: string, reason: string) => ({ id: "f", source, reason, createdAt: "2026-11-15T00:00:00.000Z", product: { id: "p", title: "Watch", store: "GadgetHub" } });
  expect(flagDetail(flag("BUYER_REPORT", "COUNTERFEIT"))).toBe("GadgetHub · buyer report: counterfeit");
  expect(flagDetail(flag("AI", "AI_DECLINED"))).toBe("GadgetHub · Vendora AI: couldn't be checked");
  expect(flagDetail(flag("AI", "NEW_REASON"))).toBe("GadgetHub · Vendora AI: something else");
  expect([flagTone("COUNTERFEIT"), flagTone("MISLEADING")]).toEqual(["danger", "warn"]);
});
