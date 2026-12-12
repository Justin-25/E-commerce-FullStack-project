import { useMemo } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { CsvExport } from "@/components/layout/CsvExport";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { LinkTabs } from "@/components/ui/LinkTabs";
import { PrevNext } from "@/components/ui/PrevNext";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { formatMonth } from "@/lib/time";
import { exportedText } from "@/pages/seller/orders/ordersState";
import { showingText } from "@/pages/seller/products/productsState";
import { AdminLoadError } from "../parts/AdminLoadError";
import { EmptyList } from "../parts/EmptyList";
import { ListSearch } from "../parts/ListSearch";
import { parseListView, tabCount } from "../parts/listView";
import { RecordName, RowChevron } from "../parts/Records";
import { storesHref } from "../stores/storesState";
import { downloadUsers, useUsers } from "./usersApi";
import { roleBadge, twoStepBadge, USER_TAB_LABEL, USER_TABS, userCount, userHref, usersEmptyText, usersHref, userStatus, type UserList, type UserRow, type UsersView } from "./usersState";

/**
 * /admin/users (Figma "Users — Desktop", Support only): every account, newest first, by role or only the locked and
 * suspended ones, searched by name or email (the top bar's search lands here). A name opens the account. "Export CSV"
 * downloads the tab (and search); each export is in the audit log.
 */
export default function UsersPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const view = useMemo(() => parseListView(params, USER_TABS), [params]);
  const list = useUsers(view);
  const data = list.data;
  if (!data && list.isError) return <AdminLoadError error={list.error} what="the users" onRetry={() => void list.refetch()} />;
  return (
    <>
      <CsvExport what="the users" run={async () => exportedText(await downloadUsers(view), data?.totalItems, "accounts")} />
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
        <LinkTabs
          label="Users by role"
          className="min-w-0 lg:flex-1"
          countOnPhones
          tabs={USER_TABS.map((tab) => ({ key: tab, to: usersHref({ tab, q: view.q, page: 1 }), label: USER_TAB_LABEL[tab], count: tabCount(userCount(tab, data?.counts)), current: tab === view.tab }))}
        />
        <ListSearch label="Search name or email" q={view.q} onSearch={(q) => void navigate(usersHref({ ...view, q, page: 1 }))} />
      </div>
      <Alert>Accounts lock for 15 minutes after 5 failed sign-ins and unlock by themselves. Every admin action is recorded in the audit log, and admins must use two-step verification.</Alert>
      {data ? <Results view={view} data={data} busy={list.isPlaceholderData} /> : <Loading />}
    </>
  );
}

function Results({ view, data, busy }: { view: UsersView; data: UserList; busy: boolean }) {
  return (
    <>
      <p role="status" className="sr-only">
        {view.q && !busy ? `${data.totalItems === 1 ? "1 account" : `${data.totalItems} accounts`} found` : ""}
      </p>
      {data.items.length === 0 ? (
        <Empty view={view} pastTheEnd={data.totalItems > 0} />
      ) : (
        <div aria-busy={busy || undefined} className={cn("@container flex flex-col gap-4 transition-opacity duration-150", busy && "opacity-60")}>
          <Table rows={data.items} back={usersHref(view)} />
          <Cards rows={data.items} back={usersHref(view)} />
          <div className="flex flex-col items-center gap-3 sm:flex-row sm:justify-between">
            <p className="type-body-s text-text-secondary">{showingText(data)}</p>
            <PrevNext label="User pages" page={view.page} totalPages={data.totalPages} href={(page) => usersHref({ ...view, page })} />
          </div>
        </div>
      )}
    </>
  );
}

const LIST_NAME = "Users, the newest first";

/** Figma's table: its fixed columns are about 590 px wide plus the name, so it needs a list about 850 px wide (53rem). */
function Table({ rows, back }: { rows: UserRow[]; back: string }) {
  const th = "px-2 py-3 type-label-xs text-text-secondary";
  const td = "px-2 py-3";
  return (
    <div className="hidden overflow-hidden rounded-xl border border-border-default bg-bg-page @min-[53rem]:block">
      <table className="w-full table-fixed border-collapse text-left">
        <caption className="sr-only">{LIST_NAME}</caption>
        <thead className="bg-bg-subtle">
          <tr className="border-b border-border-default">
            <th scope="col" className={cn(th, "pl-5")}>
              User
            </th>
            <th scope="col" className={cn(th, "w-28")}>
              Role
            </th>
            <th scope="col" className={cn(th, "w-24")}>
              Two-step
            </th>
            <th scope="col" className={cn(th, "w-20 text-right")}>
              Orders
            </th>
            <th scope="col" className={cn(th, "w-28 pl-6")}>
              Joined
            </th>
            <th scope="col" className={cn(th, "w-38")}>
              Status
            </th>
            <th scope="col" className={cn(th, "w-15 pr-5")}>
              <span className="sr-only">Open</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((u) => {
            const [role, twoStep, status] = [roleBadge(u.role), twoStepBadge(u.twoFactor), userStatus(u)];
            return (
              <tr key={u.id} className="border-b border-border-default last:border-b-0">
                <td className="py-3 pr-2 pl-5">
                  <RecordName to={userHref(u.id)} back={back} name={u.name} detail={u.email} />
                </td>
                <td className={td}>
                  <Badge variant={role.variant}>{role.label}</Badge>
                </td>
                <td className={td}>
                  <Badge variant={twoStep.variant}>{twoStep.label}</Badge>
                </td>
                <td className={cn(td, "text-right type-body-s text-text-primary")}>{u.orders}</td>
                <td className="py-3 pr-2 pl-6 type-body-xs text-text-secondary">{formatMonth(u.joinedAt)}</td>
                <td className={td}>
                  <Badge variant={status.variant}>{status.label}</Badge>
                </td>
                <td className="py-3 pr-5 pl-2">
                  <RowChevron to={userHref(u.id)} back={back} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Phones and narrow windows (Figma has no phone frame for Admin): a card per account. */
function Cards({ rows, back }: { rows: UserRow[]; back: string }) {
  return (
    <ul aria-label={LIST_NAME} className="flex flex-col gap-3 @min-[53rem]:hidden">
      {rows.map((u) => {
        const [role, status] = [roleBadge(u.role), userStatus(u)];
        return (
          <li key={u.id} className="flex flex-col gap-3 rounded-xl border border-border-default bg-bg-page p-4">
            <div className="flex items-center justify-between gap-2">
              <RecordName to={userHref(u.id)} back={back} name={u.name} detail={u.email} />
              <RowChevron to={userHref(u.id)} back={back} />
            </div>
            <div className="flex flex-wrap gap-2">
              <Badge variant={role.variant}>{role.label}</Badge>
              <Badge variant={status.variant}>{status.label}</Badge>
            </div>
            <p className="type-body-xs text-text-secondary">{[u.orders === 1 ? "1 order" : `${u.orders} orders`, `joined ${formatMonth(u.joinedAt)}`, `two-step ${u.twoFactor ? "on" : "off"}`].join(" · ")}</p>
          </li>
        );
      })}
    </ul>
  );
}

function Empty({ view, pastTheEnd }: { view: UsersView; pastTheEnd: boolean }) {
  if (pastTheEnd) return <EmptyList icon="user" title={`There's nothing on page ${view.page}`} message="The accounts fit on fewer pages." action={{ label: "Go to page 1", to: usersHref({ ...view, page: 1 }) }} />;
  return (
    <EmptyList
      icon="user"
      {...usersEmptyText(view)}
      action={view.q ? { label: "Clear the search", to: usersHref({ ...view, q: "", page: 1 }) } : undefined}
      also={view.q ? { label: "Search stores instead", to: storesHref({ tab: "all", q: view.q, page: 1 }) } : undefined}
    />
  );
}

function Loading() {
  return (
    <div aria-busy="true">
      <p role="status" className="sr-only">
        Loading the users…
      </p>
      <Skeleton className="h-96 rounded-xl" />
    </div>
  );
}
