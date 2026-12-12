import { useId } from "react";
import { AskDataCard } from "@/assistant/AskDataCard";
import { mayUse, type AdminRole } from "@/auth/adminRoles";
import { PageActions } from "@/components/layout/PageActions";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { formatAgo } from "@/lib/time";
import { CARD } from "@/pages/seller/onboarding/OnboardingParts";
import { AttentionRow } from "@/pages/seller/parts/AttentionRow";
import { BarChart } from "@/pages/seller/parts/BarChart";
import { StatCard } from "@/pages/seller/parts/StatCard";
import { businessText } from "../approvals/approvalsState";
import { AdminLoadError } from "../parts/AdminLoadError";
import { listingHref } from "../moderation/moderationState";
import { useAdminDashboard } from "./adminDashboardApi";
import { chartSummary, flagDetail, flagTone, orderBars, periodText, statCards, waitingRows, type AdminDashboard } from "./adminDashboardState";

/**
 * /admin (Figma "Admin Dashboard — Desktop"): the marketplace this month against the same days of last month, orders
 * per day, what waits for a person, "Ask your data", and the first items of the two queues. Every admin sees it; the
 * buttons show only for work their roles can open.
 */
export default function AdminDashboardPage() {
  const dashboard = useAdminDashboard();
  if (dashboard.data) return <Dashboard data={dashboard.data} />;
  if (dashboard.isError) return <AdminLoadError error={dashboard.error} what="the dashboard" onRetry={() => void dashboard.refetch()} />;
  return <Loading />;
}

function Dashboard({ data }: { data: AdminDashboard }) {
  const can = (role: AdminRole) => mayUse(data.admin.roles, role);
  const chartId = useId();
  return (
    <div className="@container flex flex-col gap-5 xl:gap-6">
      <PageActions>
        <Badge>{periodText(data.month)}</Badge>
      </PageActions>
      <section aria-label="This month" className="grid grid-cols-2 gap-3 sm:gap-5 @min-[52rem]:grid-cols-4">
        {statCards(data).map((s) => (
          <StatCard key={s.key} stat={s} />
        ))}
      </section>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_440px] xl:gap-6">
        <section aria-labelledby={chartId} className={cn(CARD, "flex min-w-0 flex-col gap-4 p-5 sm:p-6")}>
          <div className="flex flex-col gap-0.5">
            <h2 id={chartId} className="type-heading-h4 text-text-primary">
              Orders per day
            </h2>
            <p className="type-body-xs text-text-secondary">{chartSummary(data.ordersPerDay)}</p>
          </div>
          <BarChart bars={orderBars(data.ordersPerDay)} caption="Orders per day, the last 14 days" valueHeader="Orders" gapClass="gap-1 sm:gap-2" />
        </section>
        <div className="flex min-w-0 flex-col gap-5 xl:gap-6">
          <WaitingList data={data} can={can} />
          <AskDataCard area="admin" />
        </div>
      </div>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_440px] xl:gap-6">
        <Applications data={data} open={can("SUPPORT")} />
        <Flagged data={data} open={can("MODERATION")} />
      </div>
    </div>
  );
}

type Can = (role: AdminRole) => boolean;

function WaitingList({ data, can }: { data: AdminDashboard; can: Can }) {
  const titleId = useId();
  const rows = waitingRows(data.waiting);
  return (
    <section aria-labelledby={titleId} className="flex min-w-0 flex-col gap-3">
      <h2 id={titleId} className="flex min-h-8 items-center type-heading-h4 text-text-primary">
        Waiting for a person
      </h2>
      <ul className={cn(CARD, "px-4 py-1 sm:px-5")}>
        {rows.length === 0 ? (
          <AttentionRow icon="circle-check" tone="ok" title="Nothing is waiting" detail="Applications, payout accounts and refunds show here when they need someone." />
        ) : (
          rows.map((r) => (
            <AttentionRow key={r.key} icon={r.icon} tone={r.tone} title={r.title} detail={r.detail}>
              {can(r.role) && (
                <ButtonLink to={r.action.href} variant={r.action.quiet ? "ghost" : "outline"} size="s">
                  {r.action.label}
                  <span className="sr-only">{r.action.sr}</span>
                </ButtonLink>
              )}
            </AttentionRow>
          ))
        )}
      </ul>
    </section>
  );
}

/** Figma "Seller applications": the four that waited longest, and "Open queue". Cards on phones. */
function Applications({ data, open }: { data: AdminDashboard; open: boolean }) {
  const titleId = useId();
  const rows = data.queues.applications;
  const th = "px-2 py-3 type-label-xs text-text-secondary";
  const href = (id: string) => `/admin/approvals/${id}`;
  return (
    <section aria-labelledby={titleId} className="@container flex min-w-0 flex-col gap-3">
      <div className="flex min-h-8 items-center justify-between gap-3">
        <h2 id={titleId} className="type-heading-h4 text-text-primary">
          Seller applications
        </h2>
        {open && (
          <ButtonLink to="/admin/approvals" variant="ghost" size="s" trailingIcon="arrow-right">
            Open queue<span className="sr-only"> of seller applications</span>
          </ButtonLink>
        )}
      </div>
      {rows.length === 0 ? (
        <div className={cn(CARD, "flex flex-col gap-1 px-5 py-8 text-center")}>
          <p className="type-label-m text-text-primary">No one is waiting</p>
          <p className="type-body-s text-text-secondary">New applications show here, the oldest first.</p>
        </div>
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-xl border border-border-default bg-bg-page @min-[36rem]:block">
            <table className="w-full table-fixed border-collapse text-left">
              <caption className="sr-only">The applications that waited longest</caption>
              <thead className="bg-bg-subtle">
                <tr className="border-b border-border-default">
                  <th scope="col" className={cn(th, "pl-5")}>
                    Store
                  </th>
                  <th scope="col" className={cn(th, "w-36")}>
                    Category
                  </th>
                  <th scope="col" className={cn(th, "w-29")}>
                    Submitted
                  </th>
                  {open && (
                    <th scope="col" className={cn(th, "w-27 pr-5")}>
                      <span className="sr-only">Actions</span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {rows.map((a) => (
                  <tr key={a.storeId} className="border-b border-border-default last:border-b-0">
                    <td className="py-3.5 pr-2 pl-5">
                      <div className="flex items-center gap-2.5">
                        <Avatar name={a.name} size="s" />
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <p className="truncate type-label-s text-text-primary">{a.name}</p>
                          <p className="truncate type-body-xs text-text-secondary">{kind(a)}</p>
                        </div>
                      </div>
                    </td>
                    <td className="truncate px-2 py-3.5 type-body-s text-text-primary">{a.category ?? "—"}</td>
                    <td className="px-2 py-3.5 type-body-xs text-text-secondary">{a.submittedAt ? formatAgo(a.submittedAt) : "—"}</td>
                    {open && (
                      <td className="py-3.5 pr-5 pl-2 text-right">
                        <ButtonLink to={href(a.storeId)} variant="outline" size="s">
                          Review<span className="sr-only"> {a.name}</span>
                        </ButtonLink>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul aria-label="The applications that waited longest" className={cn(CARD, "px-4 py-1 @min-[36rem]:hidden")}>
            {rows.map((a) => (
              <li key={a.storeId} className="flex items-center gap-3 border-b border-border-default py-3 last:border-b-0">
                <Avatar name={a.name} size="s" />
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <p className="truncate type-label-s text-text-primary">{a.name}</p>
                  <p className="type-body-xs text-text-secondary">{[a.category, a.submittedAt && formatAgo(a.submittedAt)].filter(Boolean).join(" · ")}</p>
                </div>
                {open && (
                  <ButtonLink to={href(a.storeId)} variant="outline" size="s">
                    Review<span className="sr-only"> {a.name}</span>
                  </ButtonLink>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

const kind = (a: AdminDashboard["queues"]["applications"][number]) => businessText(a.businessType === "REGISTERED_BUSINESS" ? "REGISTERED_BUSINESS" : "INDIVIDUAL");

/** Figma "Flagged listings": the three oldest open reports, and how many are open. */
function Flagged({ data, open }: { data: AdminDashboard; open: boolean }) {
  const titleId = useId();
  const rows = data.queues.flaggedListings;
  const total = data.waiting.flaggedListings;
  return (
    <section aria-labelledby={titleId} className="flex min-w-0 flex-col gap-3">
      <div className="flex min-h-8 items-center justify-between gap-3">
        <h2 id={titleId} className="type-heading-h4 text-text-primary">
          Flagged listings
        </h2>
        {total > 0 && <Badge variant="deal">{total} open</Badge>}
      </div>
      <ul className={cn(CARD, "px-4 py-1 sm:px-5")}>
        {rows.length === 0 ? (
          <AttentionRow icon="circle-check" tone="ok" title="No open reports" detail="Listings that buyers report or Vendora AI flags show here." />
        ) : (
          rows.map((f) => (
            <AttentionRow key={f.id} icon="alert-triangle" tone={flagTone(f.reason)} title={f.product.title} detail={flagDetail(f)}>
              {open && (
                <ButtonLink to={listingHref(f.product.id, f.source === "AI" ? "ai" : "open")} variant="outline" size="s">
                  Review<span className="sr-only"> {f.product.title}</span>
                </ButtonLink>
              )}
            </AttentionRow>
          ))
        )}
      </ul>
    </section>
  );
}

function Loading() {
  return (
    <div aria-busy="true" className="@container flex flex-col gap-5 xl:gap-6">
      <p role="status" className="sr-only">
        Loading the dashboard…
      </p>
      <div className="grid grid-cols-2 gap-3 sm:gap-5 @min-[52rem]:grid-cols-4">
        {[0, 1, 2, 3].map((k) => (
          <Skeleton key={k} className="h-30 rounded-xl" />
        ))}
      </div>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_440px] xl:gap-6">
        <Skeleton className="h-72 rounded-xl" />
        <Skeleton className="h-72 rounded-xl" />
      </div>
      <Skeleton className="h-64 rounded-xl" />
    </div>
  );
}
