import type { components } from "@/api/schema";
import type { IconName } from "@/components/icons/Icon";
import type { BadgeVariant } from "@/components/ui/Badge";
import { peso } from "@/lib/money";

export type SellerDashboard = components["schemas"]["SellerDashboard"];
export type DashboardTask = SellerDashboard["tasks"][number];
export type Period = "7d" | "30d";

/** The period switch (Figma "Last 7 days ▾"). */
export const PERIODS: { value: Period; label: string }[] = [
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" }
];

/** ?period=30d; anything else is the default, the last 7 days (left out of the address). */
export const parsePeriod = (params: URLSearchParams): Period => (params.get("period") === "30d" ? "30d" : "7d");

const count = new Intl.NumberFormat("en-US");
const oneDecimal = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });

/** Figma "Good afternoon, SoundCraft Audio": by the visitor's clock. */
export function greeting(now = new Date()): string {
  const h = now.getHours();
  return h >= 5 && h < 12 ? "Good morning" : h >= 12 && h < 18 ? "Good afternoon" : "Good evening";
}

/** Figma "Here's how your store did this week."; the days are a rolling window ending today. */
export const periodSummary = (days: number) => `Here's how your store did in the last ${days} days.`;

/** Figma "vs last week"; the 30-day view compares with the 30 days before it. */
export const versusText = (days: number) => (days === 7 ? "vs last week" : "vs the 30 days before");
const beforeText = (days: number) => (days === 7 ? "the week before" : "the 30 days before");

/** Figma's delta badge: "+12.4%" green, "−3.2%" red, "0%" grey. Nothing to compare with (null): no badge. Ratings change in stars. */
export function changeBadge(change: number | null, unit: "%" | "stars" = "%"): { label: string; variant: BadgeVariant } | null {
  if (change === null) return null;
  const size = unit === "%" ? `${oneDecimal.format(Math.abs(change))}%` : Math.abs(change).toFixed(1);
  if (change > 0) return { label: `+${size}`, variant: "success" };
  if (change < 0) return { label: `−${size}`, variant: "deal" };
  return { label: unit === "%" ? "0%" : "0.0", variant: "neutral" };
}

export type StatView = {
  key: "sales" | "orders" | "visits" | "rating";
  label: string;
  value: string;
  /** The value is a rating out of 5 (a star after it). */
  stars?: boolean;
  badge: { label: string; variant: BadgeVariant } | null;
  note: string;
  /** Read after the badge when the note isn't the comparison ("+8.1%, vs last week · 12 to ship today"). */
  badgeSuffix: string | null;
};

/** Figma's four stat cards: Sales, Orders (with what's due today), Store visits and Rating, each against the period before. */
export function statCards(d: Pick<SellerDashboard, "period" | "stats">): StatView[] {
  const { days } = d.period;
  const { sales, orders, visits, rating } = d.stats;
  const vs = versusText(days);
  const nothingBefore = (what: string) => `No ${what} ${beforeText(days)}`;
  return [
    { key: "sales", label: "Sales", value: peso(sales.centavos), badge: changeBadge(sales.change), note: sales.change === null ? nothingBefore("sales") : vs, badgeSuffix: null },
    {
      key: "orders",
      label: "Orders",
      value: count.format(orders.count),
      badge: changeBadge(orders.change),
      note: orders.toShipToday === 0 ? "Nothing to ship today" : `${count.format(orders.toShipToday)} to ship today`,
      badgeSuffix: orders.change === null ? null : vs
    },
    { key: "visits", label: "Store visits", value: count.format(visits.count), badge: changeBadge(visits.change), note: visits.change === null ? nothingBefore("visits") : vs, badgeSuffix: null },
    {
      key: "rating",
      label: "Rating",
      value: rating.count > 0 ? rating.average.toFixed(1) : "—",
      stars: rating.count > 0,
      badge: changeBadge(rating.change, "stars"),
      note: rating.count > 0 ? `${count.format(rating.count)} ${rating.count === 1 ? "rating" : "ratings"}` : "No ratings yet",
      badgeSuffix: rating.change === null ? null : `stars ${vs}`
    }
  ];
}

// --- the sales chart ---

/** "₱21.4k" above a bar (Figma), "₱850" under ₱1,000, "₱1.2M" from a million. */
export function shortPeso(centavos: number): string {
  const p = centavos / 100;
  if (p >= 1_000_000) return `₱${oneDecimal.format(p / 1_000_000)}M`;
  if (p >= 1_000) return `₱${oneDecimal.format(p / 1_000)}k`;
  return `₱${count.format(Math.round(p))}`;
}

/** A Philippine day from the API ("2026-11-21") at noon in Manila: the same calendar day in any nearby time zone. */
const dayDate = (day: string) => new Date(`${day}T12:00:00+08:00`);
const weekday = new Intl.DateTimeFormat("en-US", { weekday: "short" });
const weekdayLong = new Intl.DateTimeFormat("en-US", { weekday: "long" });
const monthDay = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
const fullDay = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "short", day: "numeric" });

export type ChartBar = {
  day: string;
  /** Under the bar: "Sat" (7 days) or "Nov 21" (every 7th of 30, ending today); null = no label. */
  label: string | null;
  /** The sr-only table's row: "Saturday, Nov 21". */
  fullLabel: string;
  /** Above the bar (7 days on wider screens): "₱31.8k". */
  short: string;
  amount: string;
  /** Height against the best day, 0–100. */
  heightPct: number;
  /** Today's bar is navy (Figma), the others orange. */
  today: boolean;
};

export function chartBars(chart: Pick<SellerDashboard["chart"], "days">): ChartBar[] {
  const max = Math.max(0, ...chart.days.map((d) => d.salesCentavos));
  const last = chart.days.length - 1;
  const weekly = chart.days.length <= 7;
  return chart.days.map((d, i) => {
    const date = dayDate(d.day);
    return {
      day: d.day,
      label: weekly ? weekday.format(date) : (last - i) % 7 === 0 ? monthDay.format(date) : null,
      fullLabel: fullDay.format(date),
      short: shortPeso(d.salesCentavos),
      amount: peso(d.salesCentavos),
      heightPct: max > 0 ? Math.round((d.salesCentavos / max) * 1000) / 10 : 0,
      today: i === last
    };
  });
}

/** Figma "₱184,250 total · best day Saturday" ("best day Nov 21" over 30 days). */
export function chartSummary(chart: Pick<SellerDashboard["chart"], "totalCentavos" | "bestDay">, days: number): string {
  if (chart.totalCentavos === 0) return `No sales in the last ${days} days yet.`;
  if (!chart.bestDay) return `${peso(chart.totalCentavos)} total`;
  const best = dayDate(chart.bestDay);
  return `${peso(chart.totalCentavos)} total · best day ${days === 7 ? weekdayLong.format(best) : monthDay.format(best)}`;
}

// --- Needs attention ---

export type TaskTone = "danger" | "warn" | "info";
export type TaskLook = {
  icon: IconName;
  tone: TaskTone;
  /** The button on the right (Figma: "Open", "Ship now", "Restock"), named in full for screen readers. */
  action: { label: string; sr: string; href: string; primary?: boolean } | null;
};

/** How each kind of task looks and where its button goes. The API writes the title and the detail. */
export function taskLook(kind: DashboardTask["kind"]): TaskLook {
  switch (kind) {
    case "late":
      return { icon: "alert-triangle", tone: "danger", action: { label: "Open", sr: " the late orders", href: "/seller/orders", primary: true } };
    case "ship_today":
      return { icon: "truck", tone: "warn", action: { label: "Ship now", sr: " the orders due today", href: "/seller/orders" } };
    case "out_of_stock":
      return { icon: "package", tone: "danger", action: { label: "Restock", sr: " the items that are out of stock", href: "/seller/products?tab=out_of_stock" } };
    case "low_stock":
      return { icon: "package", tone: "info", action: { label: "Restock", sr: " the items running low", href: "/seller/products" } };
    case "payout_account":
      return { icon: "wallet", tone: "info", action: { label: "View", sr: " your payout account", href: "/seller/store" } };
    case "store_review":
      return { icon: "clock", tone: "info", action: null };
    case "store_suspended":
      return { icon: "alert-triangle", tone: "danger", action: null };
  }
}
