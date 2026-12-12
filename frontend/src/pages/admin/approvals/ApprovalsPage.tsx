import { useMemo, type FormEvent } from "react";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router";
import { Icon } from "@/components/icons/Icon";
import { PageActions } from "@/components/layout/PageActions";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { LinkTabs } from "@/components/ui/LinkTabs";
import { PrevNext } from "@/components/ui/PrevNext";
import { SearchInput } from "@/components/ui/SearchInput";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { formatAgo, formatDay } from "@/lib/time";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { showingText } from "@/pages/seller/products/productsState";
import { AdminLoadError } from "../parts/AdminLoadError";
import { ApplicationDetail } from "./ApplicationDetail";
import { useApplications, usePayoutAccounts } from "./approvalsApi";
import {
  approvalsHref,
  businessText,
  checksBadge,
  emptyText,
  isApplicationTab,
  parseView,
  tabCount,
  TAB_LABEL,
  TABS,
  waitingText,
  type ApplicationList,
  type ApplicationRow,
  type ApprovalsView
} from "./approvalsState";
import { PayoutAccounts } from "./PayoutAccounts";

/** Room for the queue (360 px) and an application beside it: Tailwind's `xl:`. */
const SPLIT = "(min-width: 80rem)";

/**
 * /admin/approvals and /admin/approvals/:id (Figma "Seller Approvals — Desktop" and "Payout Account Changes"). Wide
 * screens show the queue with one application beside it (the oldest, until another is chosen); phones and narrow
 * windows show the queue, then the application on its own with a way back. The tab, search and page stay in the
 * address. "Payout account changes" is the fifth tab: accounts changed by sellers who were already approved.
 */
export default function ApprovalsPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const view = useMemo(() => parseView(params), [params]);
  const split = useMediaQuery(SPLIT);
  const onAccounts = !isApplicationTab(view.tab);
  const alone = !split && id !== undefined && !onAccounts;
  // On the accounts tab the list is only asked for its counts (the tabs show them).
  const list = useApplications(isApplicationTab(view.tab) ? { tab: view.tab, q: view.q, page: view.page } : { tab: "pending", q: "", page: 1 }, !alone);
  const accounts = usePayoutAccounts();
  const data = list.data;

  const failed = !data && list.isError ? list : onAccounts && !accounts.data && accounts.isError ? accounts : null;
  if (failed) return <AdminLoadError error={failed.error} what="the approvals" onRetry={() => void failed.refetch()} />;

  const detail = id !== undefined && (
    <ApplicationDetail
      key={id}
      storeId={id}
      onDecided={() => {
        // Back to the queue: wide screens open the next one, phones show what's left.
        void navigate(approvalsHref(view));
        document.getElementById("main")?.focus();
      }}
    />
  );
  if (alone) {
    return (
      <>
        <ButtonLink to={approvalsHref(view)} variant="ghost" size="s" icon="chevron-left" className="self-start">
          {TAB_LABEL[view.tab]}
          <span className="sr-only"> applications</span>
        </ButtonLink>
        {detail}
      </>
    );
  }

  const badge = waitingText(onAccounts ? accounts.data?.length : data?.counts.pending, onAccounts);
  return (
    <>
      <PageActions>{badge && <Badge>{badge}</Badge>}</PageActions>
      <LinkTabs
        label="Applications by status"
        countOnPhones
        tabs={TABS.map((tab) => ({ key: tab, to: approvalsHref({ tab, q: "", page: 1 }), label: TAB_LABEL[tab], count: tabCount(tab, data?.counts, accounts.data?.length), current: tab === view.tab }))}
      />
      {onAccounts ? (
        <PayoutAccounts accounts={accounts.data} />
      ) : (
        <div className="grid items-start gap-6 xl:grid-cols-[360px_minmax(0,1fr)]">
          <Queue view={view} data={data} busy={list.isPlaceholderData} selected={id} />
          {split && (detail || <FirstOne view={view} data={data} settled={!list.isFetching} />)}
        </div>
      )}
    </>
  );
}

/** Wide screens without an application in the address open the first one (once the list is the latest). */
function FirstOne({ view, data, settled }: { view: ApprovalsView; data: ApplicationList | undefined; settled: boolean }) {
  const first = data?.items[0];
  if (data && settled) return first ? <Navigate to={approvalsHref(view, first.storeId)} replace /> : null;
  return <Skeleton className="h-96 rounded-xl" />;
}

/** Figma's left column: the search, the order, and a card per application (the open one has a navy border). */
function Queue({ view, data, busy, selected }: { view: ApprovalsView; data: ApplicationList | undefined; busy: boolean; selected: string | undefined }) {
  const navigate = useNavigate();
  const search = (q: string) => void navigate(approvalsHref({ ...view, q, page: 1 }));
  const onSearch = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    search(String(new FormData(e.currentTarget).get("q") ?? "").trim());
  };
  return (
    <section aria-label="Applications" className="flex min-w-0 flex-col gap-2.5">
      {/* Keyed by the search, so Back (another search in the address) shows that search in the box. */}
      <form key={view.q} role="search" aria-label="Applications" onSubmit={onSearch}>
        <SearchInput
          name="q"
          label="Search store name or email"
          placeholder="Search store name or email"
          defaultValue={view.q}
          maxLength={100}
          enterKeyHint="search"
          onChange={(e) => {
            if (e.currentTarget.value === "" && view.q) search("");
          }}
        />
      </form>
      {!data ? (
        <div aria-busy="true" className="flex flex-col gap-2.5">
          <p role="status" className="sr-only">
            Loading the applications…
          </p>
          {[0, 1, 2].map((k) => (
            <Skeleton key={k} className="h-21 rounded-lg" />
          ))}
        </div>
      ) : (
        <>
          {view.q && (
            <p role="status" className="sr-only">
              {busy ? "" : `${data.totalItems === 1 ? "1 application" : `${data.totalItems} applications`} found`}
            </p>
          )}
          {data.items.length === 0 ? (
            <Empty view={view} pastTheEnd={data.totalItems > 0} />
          ) : (
            <div aria-busy={busy || undefined} className={cn("flex flex-col gap-2.5 transition-opacity duration-150", busy && "opacity-60")}>
              <p className="type-body-xs text-text-secondary">{view.tab === "pending" ? "Oldest first" : "Newest first"}</p>
              <ul className="flex flex-col gap-2.5">
                {data.items.map((a) => (
                  <QueueCard key={a.storeId} row={a} href={approvalsHref(view, a.storeId)} current={a.storeId === selected} />
                ))}
              </ul>
              {data.totalPages > 1 && (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <p className="type-body-xs text-text-secondary">{showingText(data)}</p>
                  <PrevNext label="Application pages" page={view.page} totalPages={data.totalPages} href={(page) => approvalsHref({ ...view, page })} />
                </div>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}

function QueueCard({ row, href, current }: { row: ApplicationRow; href: string; current: boolean }) {
  const badge = checksBadge(row.checks.passed, row.checks.total);
  const when = row.status !== "PENDING" && row.reviewedAt ? `Reviewed ${formatDay(row.reviewedAt)}` : row.submittedAt ? `Submitted ${formatAgo(row.submittedAt)}` : null;
  return (
    <li>
      <Link
        to={href}
        aria-current={current ? "true" : undefined}
        className={cn(
          "flex items-center gap-3 rounded-lg p-3.5",
          current ? "bg-bg-page inset-ring-2 inset-ring-border-focus" : "bg-bg-page inset-ring inset-ring-border-default hover:bg-bg-muted"
        )}
      >
        <Avatar name={row.name} src={row.logoUrl} tone={current ? "accent" : "inverse"} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate type-label-m text-text-primary">{row.name}</span>
          <span className="truncate type-body-xs text-text-secondary">
            {businessText(row.businessType)}
            {row.category && ` · ${row.category}`}
          </span>
          {when && <span className="type-body-xs text-text-secondary">{when}</span>}
        </span>
        <Badge variant={badge.variant}>
          {badge.label}
          <span className="sr-only"> checks passed</span>
        </Badge>
      </Link>
    </li>
  );
}

function Empty({ view, pastTheEnd }: { view: ApprovalsView; pastTheEnd: boolean }) {
  const text = pastTheEnd ? { title: `There's nothing on page ${view.page}`, message: "The applications fit on fewer pages." } : emptyText(view);
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-border-default bg-bg-page px-6 py-10 text-center">
      <span aria-hidden className="flex size-14 items-center justify-center rounded-full bg-bg-muted text-icon-primary">
        <Icon name="badge-check" size={26} />
      </span>
      <h2 className="type-heading-h4 break-words text-text-primary">{text.title}</h2>
      <p className="type-body-s text-text-secondary">{text.message}</p>
      {(pastTheEnd || view.q) && (
        <ButtonLink to={approvalsHref({ ...view, q: pastTheEnd ? view.q : "", page: 1 })} variant="outline" size="s">
          {pastTheEnd ? "Go to page 1" : "Clear the search"}
        </ButtonLink>
      )}
    </div>
  );
}
