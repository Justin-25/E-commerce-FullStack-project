import * as Menu from "@radix-ui/react-dropdown-menu";
import { useId, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { Icon, type IconName } from "@/components/icons/Icon";
import { PageActions } from "@/components/layout/PageActions";
import { Badge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { buttonClass } from "@/components/ui/buttonStyles";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { peso } from "@/lib/money";
import { LoadError } from "@/pages/account/security/parts";
import { CARD } from "../onboarding/OnboardingParts";
import { itemsText, statusBadge, type OrderRow } from "../orders/ordersState";
import { useSellerDashboard } from "./dashboardApi";
import {
  chartBars,
  chartSummary,
  greeting,
  parsePeriod,
  periodSummary,
  PERIODS,
  statCards,
  taskLook,
  type DashboardTask,
  type Period,
  type SellerDashboard,
  type StatView,
  type TaskTone
} from "./dashboardState";

/**
 * /seller (Figma "Seller Dashboard — Desktop" and "— Mobile"; decided 2026-12-12): how the store did in the last 7 or
 * 30 days (the period lives in the address), sales per day, the latest orders (not on phones, like Figma) and what
 * needs attention now. "Ask your data" joins the chart in F5 (the AI assistant).
 */
export default function DashboardPage() {
  const [params, setParams] = useSearchParams();
  const period = parsePeriod(params);
  const dashboard = useSellerDashboard(period);
  const choose = (next: Period) => setParams(next === "7d" ? {} : { period: next });

  const actions = (
    <PageActions>
      <ButtonLink to="/seller/products/new" variant="primary" size="m" icon="plus">
        Add product
      </ButtonLink>
    </PageActions>
  );
  if (dashboard.data) {
    return (
      <>
        {actions}
        <Dashboard data={dashboard.data} period={period} onPeriod={choose} busy={dashboard.isPlaceholderData} />
      </>
    );
  }
  if (dashboard.isError) {
    return (
      <>
        {actions}
        <LoadError what="your dashboard" onRetry={() => void dashboard.refetch()} />
      </>
    );
  }
  return (
    <>
      {actions}
      <Loading />
    </>
  );
}

function Dashboard({ data, period, onPeriod, busy }: { data: SellerDashboard; period: Period; onPeriod: (p: Period) => void; busy: boolean }) {
  const days = data.period.days;
  return (
    <div aria-busy={busy || undefined} className={cn("@container flex flex-col gap-5 transition-opacity duration-200 ease-vendora xl:gap-6", busy && "opacity-60")}>
      {/* Phones: the period switch under the greeting, so the greeting keeps the whole width. */}
      <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-col gap-0.5 sm:flex-1">
          <p className="type-heading-h3 text-text-primary lg:type-heading-h2">
            {greeting()}, {data.store.name}
          </p>
          <p className="type-body-s text-text-secondary">{periodSummary(days)}</p>
        </div>
        <PeriodMenu value={period} onChange={onPeriod} />
      </div>
      <section aria-label="Your numbers" className="grid grid-cols-2 gap-3 sm:gap-5 @min-[52rem]:grid-cols-4">
        {statCards(data).map((s) => (
          <StatCard key={s.key} stat={s} />
        ))}
      </section>
      <SalesChart data={data} />
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_420px] xl:gap-6">
        <RecentOrders rows={data.recentOrders} />
        <Tasks tasks={data.tasks} />
      </div>
    </div>
  );
}

/** Figma "Last 7 days ▾": a menu of the two periods (Radix does the keyboard work). */
function PeriodMenu({ value, onChange }: { value: Period; onChange: (p: Period) => void }) {
  const current = PERIODS.find((p) => p.value === value)?.label ?? "";
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger className={buttonClass({ variant: "outline", size: "s" })}>
        <span className="sr-only">Period: </span>
        {current}
        <Icon name="chevron-down" size={16} />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content align="end" sideOffset={6} className="vd-menu z-50 min-w-48 rounded-lg bg-bg-page p-1.5 shadow-lg inset-ring inset-ring-border-default">
          <Menu.RadioGroup value={value} onValueChange={(v) => onChange(v as Period)}>
            {PERIODS.map((p) => (
              <Menu.RadioItem
                key={p.value}
                value={p.value}
                className="flex h-10 cursor-pointer select-none items-center justify-between gap-4 rounded-md px-3 type-body-s text-text-primary outline-none data-highlighted:bg-bg-muted data-[state=checked]:type-label-m"
              >
                {p.label}
                <Menu.ItemIndicator>
                  <Icon name="check" size={16} />
                </Menu.ItemIndicator>
              </Menu.RadioItem>
            ))}
          </Menu.RadioGroup>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}

/** Figma "StatCard": the label, the value (Price/L), the change badge and a short note. */
function StatCard({ stat }: { stat: StatView }) {
  return (
    <div className={cn(CARD, "flex min-w-0 flex-col gap-2 p-4 sm:p-5")}>
      <h2 className="type-body-s text-text-secondary">{stat.label}</h2>
      <p className="type-price-l text-text-primary">
        {stat.value}
        {stat.stars && (
          <>
            <Icon name="star-filled" size={22} className="ml-1 inline-block -translate-y-0.5 align-middle text-icon-warning" />
            <span className="sr-only"> out of 5</span>
          </>
        )}
      </p>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {stat.badge && (
          <Badge variant={stat.badge.variant}>
            {stat.badge.label}
            {stat.badgeSuffix && <span className="sr-only"> {stat.badgeSuffix},</span>}
          </Badge>
        )}
        <p className="min-w-0 flex-1 type-body-xs text-text-muted">{stat.note}</p>
      </div>
    </div>
  );
}

/**
 * Figma's bar chart: a bar a day, today's navy and the rest orange, the amount above each bar over 7 days (not on
 * phones, like Figma's mobile frame). Drawn with plain elements, no chart library; screen readers get a table instead.
 */
function SalesChart({ data }: { data: SellerDashboard }) {
  const titleId = useId();
  const days = data.period.days;
  const bars = chartBars(data.chart);
  const weekly = days === 7;
  return (
    <section aria-labelledby={titleId} className={cn(CARD, "flex flex-col gap-4 p-5 sm:p-6")}>
      <div className="flex flex-col gap-0.5">
        <h2 id={titleId} className="type-heading-h4 text-text-primary">
          Sales in the last {days} days
        </h2>
        <p className="type-body-xs text-text-secondary">{chartSummary(data.chart, days)}</p>
      </div>
      <div aria-hidden className={cn("flex items-stretch", weekly ? "gap-2 sm:gap-4" : "gap-0.5 sm:gap-1.5")}>
        {bars.map((b) => (
          <div key={b.day} title={`${b.fullLabel}: ${b.amount}`} className="flex min-w-0 flex-1 flex-col items-center gap-2">
            {weekly && <span className="hidden h-4 type-label-xs text-text-secondary sm:block">{b.short}</span>}
            <div className="flex h-40 w-full items-end">
              <div
                className={cn("w-full rounded-t-md", b.heightPct === 0 ? "h-0.5 rounded-none bg-border-default" : b.today ? "bg-bg-inverse" : "bg-bg-accent")}
                style={b.heightPct === 0 ? undefined : { height: `max(4px, ${b.heightPct}%)` }}
              />
            </div>
            <span className="h-4 whitespace-nowrap type-body-xs text-text-muted">{b.label ?? ""}</span>
          </div>
        ))}
      </div>
      <table className="sr-only">
        <caption>Sales per day</caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">Sales</th>
          </tr>
        </thead>
        <tbody>
          {bars.map((b) => (
            <tr key={b.day}>
              <th scope="row">{b.today ? `Today, ${b.fullLabel}` : b.fullLabel}</th>
              <td>{b.amount}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/** Figma "Recent orders": the five latest, and "View all". Not on phones (Figma's mobile frame leaves it out). */
function RecentOrders({ rows }: { rows: OrderRow[] }) {
  const titleId = useId();
  const th = "px-2 py-3 type-label-xs text-text-secondary";
  return (
    <section aria-labelledby={titleId} className="hidden min-w-0 flex-col gap-3 md:flex">
      <div className="flex min-h-8 items-center justify-between gap-3">
        <h2 id={titleId} className="type-heading-h4 text-text-primary">
          Recent orders
        </h2>
        <ButtonLink to="/seller/orders?tab=all" variant="ghost" size="s" trailingIcon="arrow-right">
          View all<span className="sr-only"> orders</span>
        </ButtonLink>
      </div>
      {rows.length === 0 ? (
        <div className={cn(CARD, "flex flex-col gap-1 px-5 py-8 text-center")}>
          <p className="type-label-m text-text-primary">No orders yet</p>
          <p className="type-body-s text-text-secondary">Orders show here as soon as buyers place them.</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border-default bg-bg-page">
          <table className="w-full table-fixed border-collapse">
            <caption className="sr-only">The 5 latest orders</caption>
            <thead className="bg-bg-subtle">
              <tr className="border-b border-border-default">
                <th scope="col" className={cn(th, "w-27.5 pl-5 text-left")}>
                  Order
                </th>
                <th scope="col" className={cn(th, "text-left")}>
                  Customer
                </th>
                <th scope="col" className={cn(th, "w-20 text-left")}>
                  Items
                </th>
                <th scope="col" className={cn(th, "w-25 text-right")}>
                  Total
                </th>
                <th scope="col" className={cn(th, "w-37.5 pr-5 pl-4 text-left")}>
                  Status
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const status = statusBadge(r);
                return (
                  <tr key={r.id} className="border-b border-border-default last:border-b-0">
                    <td className="py-3.5 pr-2 pl-5">
                      <Link to={`/seller/orders/${r.id}`} className="type-label-s text-text-primary hover:underline">
                        #{r.number}
                      </Link>
                    </td>
                    <td className="px-2 py-3.5">
                      <p className="truncate type-label-s text-text-primary">{r.customer.name}</p>
                      <p className="truncate type-body-xs text-text-secondary">{r.customer.city}</p>
                    </td>
                    <td className="px-2 py-3.5 type-body-s text-text-primary">{itemsText(r.items).units}</td>
                    <td className="px-2 py-3.5 text-right type-body-s text-text-primary">{peso(r.subtotalCentavos)}</td>
                    <td className="py-3.5 pr-5 pl-4">
                      <Badge variant={status.variant}>{status.label}</Badge>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

const TONE: Record<TaskTone | "ok", string> = {
  danger: "bg-bg-danger-subtle text-icon-danger",
  warn: "bg-bg-warning-subtle text-icon-warning",
  info: "bg-bg-muted text-icon-primary",
  ok: "bg-bg-success-subtle text-icon-success"
};

/** Figma "Needs attention": what the seller can act on now, most urgent first, each with the button that fixes it. */
function Tasks({ tasks }: { tasks: DashboardTask[] }) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className="flex min-w-0 flex-col gap-3">
      <h2 id={titleId} className="flex min-h-8 items-center type-heading-h4 text-text-primary">
        Needs attention
      </h2>
      <ul className={cn(CARD, "px-4 py-1 sm:px-5")}>
        {tasks.length === 0 ? (
          <TaskRow icon="circle-check" tone="ok" title="You're all caught up" detail="Nothing needs your attention right now." />
        ) : (
          tasks.map((t) => {
            const look = taskLook(t.kind);
            return (
              <TaskRow key={`${t.kind}-${t.title}`} icon={look.icon} tone={look.tone} title={t.title} detail={t.detail}>
                {look.action && (
                  <ButtonLink to={look.action.href} variant={look.action.primary ? "primary" : "outline"} size="s">
                    {look.action.label}
                    <span className="sr-only">{look.action.sr}</span>
                  </ButtonLink>
                )}
              </TaskRow>
            );
          })
        )}
      </ul>
    </section>
  );
}

function TaskRow({ icon, tone, title, detail, children }: { icon: IconName; tone: TaskTone | "ok"; title: string; detail: string; children?: ReactNode }) {
  return (
    <li className="flex items-center gap-3 border-b border-border-default py-3 last:border-b-0">
      <span aria-hidden className={cn("flex size-9 shrink-0 items-center justify-center rounded-full", TONE[tone])}>
        <Icon name={icon} size={18} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="type-label-s text-text-primary">{title}</p>
        <p className="type-body-xs text-text-secondary">{detail}</p>
      </div>
      {children}
    </li>
  );
}

function Loading() {
  return (
    <div aria-busy="true" className="@container flex flex-col gap-5 xl:gap-6">
      <p role="status" className="sr-only">
        Loading your dashboard…
      </p>
      <Skeleton className="h-12 w-80 max-w-full rounded-lg" />
      <div className="grid grid-cols-2 gap-3 sm:gap-5 @min-[52rem]:grid-cols-4">
        {[0, 1, 2, 3].map((k) => (
          <Skeleton key={k} className="h-30 rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-72 rounded-xl" />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_420px] xl:gap-6">
        <Skeleton className="hidden h-64 rounded-xl md:block" />
        <Skeleton className="h-48 rounded-xl" />
      </div>
    </div>
  );
}
