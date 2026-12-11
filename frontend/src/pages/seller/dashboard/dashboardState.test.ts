import { describe, expect, it } from "vitest";
import { changeBadge, chartBars, chartSummary, greeting, parsePeriod, shortPeso, statCards, taskLook, type SellerDashboard } from "./dashboardState";

// The chart's days are read at noon in Manila, so they're the same calendar days on this PC and on CI (UTC).
const stats = (over: Partial<SellerDashboard["stats"]> = {}): SellerDashboard["stats"] => ({
  sales: { centavos: 18_425_000, previousCentavos: 16_392_000, change: 12.4 },
  orders: { count: 96, previous: 89, change: 8.1, toShipToday: 12 },
  visits: { count: 8412, previous: 8690, change: -3.2 },
  rating: { average: 4.9, count: 12_841, change: 0.1 },
  ...over
});

describe("the dashboard", () => {
  it("reads the period from the address (anything else is the last 7 days)", () => {
    expect(parsePeriod(new URLSearchParams("period=30d"))).toBe("30d");
    expect(parsePeriod(new URLSearchParams("period=90d"))).toBe("7d");
    expect(parsePeriod(new URLSearchParams(""))).toBe("7d");
  });

  it("greets by the time of day", () => {
    expect(greeting(new Date(2026, 10, 17, 8))).toBe("Good morning");
    expect(greeting(new Date(2026, 10, 17, 15))).toBe("Good afternoon");
    expect(greeting(new Date(2026, 10, 17, 18))).toBe("Good evening");
    expect(greeting(new Date(2026, 10, 17, 2))).toBe("Good evening");
  });

  it("shows changes like Figma's badges, and none when there's nothing to compare with", () => {
    expect(changeBadge(12.4)).toEqual({ label: "+12.4%", variant: "success" });
    expect(changeBadge(-3.2)).toEqual({ label: "−3.2%", variant: "deal" });
    expect(changeBadge(100)).toEqual({ label: "+100%", variant: "success" });
    expect(changeBadge(0)).toEqual({ label: "0%", variant: "neutral" });
    expect(changeBadge(null)).toBeNull();
    expect(changeBadge(0.1, "stars")).toEqual({ label: "+0.1", variant: "success" });
    expect(changeBadge(-0.2, "stars")).toEqual({ label: "−0.2", variant: "deal" });
  });

  it("fills Figma's four stat cards", () => {
    const cards = statCards({ period: { days: 7, from: "", to: "" }, stats: stats() });
    expect(cards.map((c) => [c.label, c.value, c.badge?.label ?? null, c.note])).toEqual([
      ["Sales", "₱184,250", "+12.4%", "vs last week"],
      ["Orders", "96", "+8.1%", "12 to ship today"],
      ["Store visits", "8,412", "−3.2%", "vs last week"],
      ["Rating", "4.9", "+0.1", "12,841 ratings"]
    ]);
    expect(cards[1]?.badgeSuffix).toBe("vs last week");
    expect(cards[3]).toMatchObject({ stars: true, badgeSuffix: "stars vs last week" });
  });

  it("says when there's nothing to compare with, nothing to ship, and no ratings yet", () => {
    const fresh = stats({
      sales: { centavos: 0, previousCentavos: 0, change: null },
      orders: { count: 0, previous: 0, change: null, toShipToday: 0 },
      visits: { count: 3, previous: 0, change: null },
      rating: { average: 0, count: 0, change: null }
    });
    const cards = statCards({ period: { days: 30, from: "", to: "" }, stats: fresh });
    expect(cards.map((c) => [c.value, c.badge, c.note])).toEqual([
      ["₱0", null, "No sales the 30 days before"],
      ["0", null, "Nothing to ship today"],
      ["3", null, "No visits the 30 days before"],
      ["—", null, "No ratings yet"]
    ]);
    expect(cards[3]?.stars).toBe(false);
    expect(statCards({ period: { days: 30, from: "", to: "" }, stats: stats() })[0]?.note).toBe("vs the 30 days before");
  });

  it("writes short amounts above the bars", () => {
    expect([shortPeso(2_140_000), shortPeso(3_175_000), shortPeso(2_100_000), shortPeso(85_000), shortPeso(0), shortPeso(125_000_000)]).toEqual(["₱21.4k", "₱31.8k", "₱21k", "₱850", "₱0", "₱1.3M"]);
  });

  it("draws a bar a day: weekdays over 7 days, a date every 7th day over 30, today last", () => {
    const week = ["2026-11-11", "2026-11-12", "2026-11-13", "2026-11-14", "2026-11-15", "2026-11-16", "2026-11-17"].map((day, i) => ({ day, salesCentavos: [2_140_000, 2_490_000, 1_980_000, 2_830_000, 3_175_000, 3_360_000, 0][i] ?? 0 }));
    const bars = chartBars({ days: week });
    expect(bars.map((b) => b.label)).toEqual(["Wed", "Thu", "Fri", "Sat", "Sun", "Mon", "Tue"]);
    expect(bars.map((b) => b.heightPct)).toEqual([63.7, 74.1, 58.9, 84.2, 94.5, 100, 0]);
    expect(bars.map((b) => b.today)).toEqual([false, false, false, false, false, false, true]);
    expect(bars[5]).toMatchObject({ fullLabel: "Monday, Nov 16", short: "₱33.6k", amount: "₱33,600" });

    const month = Array.from({ length: 30 }, (_, i) => ({ day: new Date(Date.UTC(2026, 9, 19 + i)).toISOString().slice(0, 10), salesCentavos: 0 }));
    const labels = chartBars({ days: month }).flatMap((b) => (b.label ? [b.label] : []));
    expect(labels).toEqual(["Oct 20", "Oct 27", "Nov 3", "Nov 10", "Nov 17"]);
    expect(chartBars({ days: month }).every((b) => b.heightPct === 0)).toBe(true);
  });

  it("sums the chart up like Figma", () => {
    expect(chartSummary({ totalCentavos: 18_425_000, bestDay: "2026-11-14" }, 7)).toBe("₱184,250 total · best day Saturday");
    expect(chartSummary({ totalCentavos: 18_425_000, bestDay: "2026-11-14" }, 30)).toBe("₱184,250 total · best day Nov 14");
    expect(chartSummary({ totalCentavos: 0, bestDay: null }, 7)).toBe("No sales in the last 7 days yet.");
  });

  it("gives each task the button that fixes it", () => {
    expect(taskLook("late")).toMatchObject({ tone: "danger", action: { label: "Open", href: "/seller/orders", primary: true } });
    expect(taskLook("ship_today").action).toMatchObject({ label: "Ship now", href: "/seller/orders" });
    expect(taskLook("out_of_stock").action?.href).toBe("/seller/products?tab=out_of_stock");
    expect(taskLook("low_stock").action?.href).toBe("/seller/products");
    expect(taskLook("payout_account").action?.href).toBe("/seller/store");
    expect(taskLook("store_review").action).toBeNull();
    expect(taskLook("store_suspended")).toMatchObject({ tone: "danger", action: null });
  });
});
