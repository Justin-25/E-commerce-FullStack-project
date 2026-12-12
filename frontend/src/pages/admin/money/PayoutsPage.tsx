import { useMemo, useState, type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { CopyButton } from "@/components/ui/CopyButton";
import { LinkTabs } from "@/components/ui/LinkTabs";
import { PrevNext } from "@/components/ui/PrevNext";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { peso } from "@/lib/money";
import { formatDayTime } from "@/lib/time";
import { problem } from "@/pages/account/security/securityApi";
import { StatCard } from "@/pages/seller/parts/StatCard";
import { showingText } from "@/pages/seller/products/productsState";
import { AdminLoadError } from "../parts/AdminLoadError";
import { EmptyList } from "../parts/EmptyList";
import { ListSearch } from "../parts/ListSearch";
import { parseListView, type ListView } from "../parts/listView";
import { usePayoutActions, usePayouts, useRefunds } from "./moneyApi";
import { MoneyTop } from "./MoneyParts";
import {
  accountMethod,
  PAYOUT_TAB_LABEL,
  PAYOUT_TABS,
  payoutAccountText,
  payoutCount,
  payoutOutcome,
  payoutsEmptyText,
  payoutsHref,
  payoutStats,
  spacedNumber,
  type PayoutAccount,
  type PayoutList,
  type PayoutRow,
  type PayoutTab
} from "./moneyState";
import { MarkFailedModal, MarkPaidModal } from "./PayoutModals";

/**
 * /admin/money/payouts (Figma "Admin Payouts — Desktop", Finance only): the payouts to transfer, the oldest first.
 * "Show account" reveals the full number (logged each time), the admin sends the money from the bank or GCash, then
 * marks the payout paid with the transfer's reference, or failed. A seller who changed their account after the payout
 * was made: no number, only "Mark failed" (or "Already sent", when the transfer was made before the change).
 */
export default function PayoutsPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const view = useMemo(() => parseListView(params, PAYOUT_TABS), [params]);
  const list = usePayouts(view);
  const data = list.data;
  // The other tab's count ("Refunds (2 need a person)"); its list is ready when the tab is opened.
  const needPerson = useRefunds({ tab: "needs_person", q: "", page: 1 }).data?.counts.needsPerson;

  if (!data && list.isError) return <AdminLoadError error={list.error} what="the payouts" onRetry={() => void list.refetch()} />;
  return (
    <>
      <MoneyTop current="payouts" needPerson={needPerson} />
      <section aria-label="Payouts in numbers" className="@container">
        <div className="grid gap-3 sm:gap-5 @min-[44rem]:grid-cols-3">
          {data ? payoutStats(data).map((s) => <StatCard key={s.key} stat={s} />) : [0, 1, 2].map((k) => <Skeleton key={k} className="h-30 rounded-xl" />)}
        </div>
      </section>
      <Alert title="Send each payout, then mark it">
        Show account → send it from the bank or GCash → Mark paid with the receipt's reference (the seller sees it). Each action asks you to confirm it's you and is recorded.
      </Alert>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
        <LinkTabs
          label="Payouts by status"
          className="min-w-0 lg:flex-1"
          countOnPhones
          tabs={PAYOUT_TABS.map((tab) => ({ key: tab, to: payoutsHref({ tab, q: view.q, page: 1 }), label: PAYOUT_TAB_LABEL[tab], count: payoutCount(tab, data?.counts), current: tab === view.tab }))}
        />
        <ListSearch label="Search reference or store" q={view.q} onSearch={(q) => void navigate(payoutsHref({ ...view, q, page: 1 }))} />
      </div>
      {data ? <Results view={view} data={data} busy={list.isPlaceholderData} /> : <Loading />}
    </>
  );
}

type Deciding = { what: "paid" | "failed"; payout: PayoutRow; open: boolean; /** A fresh form each time one opens. */ n: number };

function Results({ view, data, busy }: { view: ListView<PayoutTab>; data: PayoutList; busy: boolean }) {
  const actions = usePayoutActions();
  // Full account numbers: only on the page, only while they're on show (never in the query cache).
  const [accounts, setAccounts] = useState<Record<string, PayoutAccount>>({});
  const [loading, setLoading] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [deciding, setDeciding] = useState<Deciding | null>(null);

  const toggleAccount = (p: PayoutRow) => {
    if (accounts[p.id]) return setAccounts((a) => Object.fromEntries(Object.entries(a).filter(([id]) => id !== p.id)));
    if (loading) return;
    setLoading(p.id);
    setFailed(null);
    actions
      .showAccount(p.id)
      .then((account) => setAccounts((a) => ({ ...a, [p.id]: account })))
      .catch((err: unknown) => {
        setFailed(`${p.reference}: ${problem(err)}`);
        actions.refresh(); // the seller changed it, or another admin marked the payout: show how it is now
      })
      .finally(() => setLoading(null));
  };
  const decide = (what: Deciding["what"], payout: PayoutRow) => setDeciding((d) => ({ what, payout, open: true, n: (d?.n ?? 0) + 1 }));

  const row: RowView = (p) => {
    const account = p.accountChanged ? undefined : accounts[p.id];
    const named = <span className="sr-only"> {p.reference}</span>;
    if (p.status !== "PROCESSING") {
      const outcome = payoutOutcome(p);
      return {
        account: <span className="type-body-s text-text-secondary">{payoutAccountText(p)}</span>,
        end: (
          <div className="flex min-w-0 flex-col gap-0.5">
            <p className="type-label-s break-words text-text-primary">{outcome.title}</p>
            <p className="type-body-xs text-text-secondary">{outcome.detail}</p>
          </div>
        )
      };
    }
    return {
      account: p.accountChanged ? (
        <Badge variant="deal">Account changed</Badge>
      ) : account ? (
        <div className="flex flex-col gap-0.5">
          <p className="flex items-center gap-1.5 type-label-s text-text-primary">
            <span className="min-w-0 break-words">{spacedNumber(account.accountNumber)}</span>
            <CopyButton value={account.accountNumber} label={`Copy the account number of ${p.store.name}`} copied="Account number copied" />
          </p>
          <p className="type-body-xs break-words text-text-secondary">
            {accountMethod(account)} · {account.accountName}
          </p>
        </div>
      ) : (
        <span className="type-body-s text-text-secondary">{payoutAccountText(p)}</span>
      ),
      end: p.accountChanged ? (
        <Buttons>
          <Button variant="ghost" size="s" onClick={() => decide("paid", p)}>
            Already sent{named}
          </Button>
          <Button variant="outline" size="s" icon="x" onClick={() => decide("failed", p)}>
            Mark failed{named}
          </Button>
        </Buttons>
      ) : (
        <Buttons>
          <Button variant="ghost" size="s" icon={account ? "eye-off" : "eye"} aria-busy={loading === p.id || undefined} onClick={() => toggleAccount(p)}>
            {account ? "Hide account" : "Show account"}
            {named}
          </Button>
          <Button variant="secondary" size="s" icon="check" onClick={() => decide("paid", p)}>
            Mark paid{named}
          </Button>
          <Button variant="ghost" size="s" onClick={() => decide("failed", p)}>
            Failed{named}
          </Button>
        </Buttons>
      )
    };
  };

  const close = () => setDeciding((d) => d && { ...d, open: false });
  return (
    <>
      <p role="status" className="sr-only">
        {view.q && !busy ? `${data.totalItems === 1 ? "1 payout" : `${data.totalItems} payouts`} found` : ""}
      </p>
      {failed && (
        <Alert tone="danger" role="alert" title="We couldn't show the account">
          {failed}
        </Alert>
      )}
      {data.items.length === 0 ? (
        <Empty view={view} pastTheEnd={data.totalItems > 0} />
      ) : (
        <div aria-busy={busy || undefined} className={cn("@container flex flex-col gap-4 transition-opacity duration-150", busy && "opacity-60")}>
          <Table rows={data.items} tab={view.tab} row={row} />
          <Cards rows={data.items} tab={view.tab} row={row} />
          {view.tab === "in_progress" && (
            <p className="type-body-xs text-text-secondary">
              Account changed: the seller changed where their money goes after this payout was made. Don't transfer: mark it failed, and it's paid again to the new account once Support has checked it.
            </p>
          )}
          <div className="flex flex-col items-center gap-3 sm:flex-row sm:justify-between">
            <p className="type-body-s text-text-secondary">{showingText(data)}</p>
            <PrevNext label="Payout pages" page={view.page} totalPages={data.totalPages} href={(page) => payoutsHref({ ...view, page })} />
          </div>
        </div>
      )}
      {/* Outside the list: the payout leaves it once it's marked, and the Modal still has the result to say. */}
      {deciding?.what === "paid" && <MarkPaidModal key={deciding.n} payout={deciding.payout} account={accounts[deciding.payout.id]} open={deciding.open} onClose={close} />}
      {deciding?.what === "failed" && <MarkFailedModal key={deciding.n} payout={deciding.payout} open={deciding.open} onClose={close} />}
    </>
  );
}

type RowView = (p: PayoutRow) => { account: ReactNode; /** The buttons, or what happened. */ end: ReactNode };
const LIST_NAME: Record<PayoutTab, string> = { in_progress: "Payouts to transfer, the oldest first", failed: "Failed payouts, the newest first", paid: "Paid payouts, the newest first" };
const END_NAME: Record<PayoutTab, string> = { in_progress: "Actions", failed: "Why it failed", paid: "Transfer reference" };

const Buttons = ({ children }: { children: ReactNode }) => <div className="flex flex-wrap items-center justify-end gap-1">{children}</div>;

/** Figma's table: its fixed columns are about 880 px wide plus the store, so it needs a list about 1010 px wide (63rem). */
function Table({ rows, tab, row }: { rows: PayoutRow[]; tab: PayoutTab; row: RowView }) {
  const th = "px-2 py-3 type-label-xs text-text-secondary";
  const td = "px-2 py-3.5 type-body-s text-text-primary";
  const open = tab === "in_progress";
  return (
    <div className="hidden overflow-hidden rounded-xl border border-border-default bg-bg-page @min-[63rem]:block">
      <table className="w-full table-fixed border-collapse text-left">
        <caption className="sr-only">{LIST_NAME[tab]}</caption>
        <thead className="bg-bg-subtle">
          <tr className="border-b border-border-default">
            <th scope="col" className={cn(th, "w-45 pl-5")}>
              Payout
            </th>
            <th scope="col" className={th}>
              Store
            </th>
            <th scope="col" className={cn(th, "w-43")}>
              Account
            </th>
            <th scope="col" className={cn(th, "w-16 text-right")}>
              Orders
            </th>
            <th scope="col" className={cn(th, "w-28 text-right")}>
              Amount
            </th>
            <th scope="col" className={cn(th, "w-88 pr-5", !open && "pl-6")}>
              <span className={cn(open && "sr-only")}>{END_NAME[tab]}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => {
            const view = row(p);
            return (
              <tr key={p.id} className="border-b border-border-default last:border-b-0">
                <td className="py-3.5 pr-2 pl-5">
                  <p className="truncate type-label-s text-text-primary">{p.reference}</p>
                  <p className="type-body-xs text-text-secondary">{formatDayTime(p.createdAt)}</p>
                </td>
                <td className="px-2 py-3.5 type-label-s break-words text-text-primary">{p.store.name}</td>
                <td className="px-2 py-3.5">{view.account}</td>
                <td className={cn(td, "text-right")}>{p.orders}</td>
                <td className={cn(td, "text-right")}>{peso(p.amountCentavos)}</td>
                <td className={cn("py-3.5 pr-5", open ? "pl-2" : "pl-6")}>{view.end}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Phones and narrow windows (Figma has no phone frame for Admin): a card per payout. */
function Cards({ rows, tab, row }: { rows: PayoutRow[]; tab: PayoutTab; row: RowView }) {
  return (
    <ul aria-label={LIST_NAME[tab]} className="flex flex-col gap-3 @min-[63rem]:hidden">
      {rows.map((p) => {
        const view = row(p);
        return (
          <li key={p.id} className="flex flex-col gap-3 rounded-xl border border-border-default bg-bg-page p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 flex-col gap-0.5">
                <p className="type-label-m break-words text-text-primary">{p.store.name}</p>
                <p className="type-body-xs break-words text-text-secondary">
                  {p.reference} · {formatDayTime(p.createdAt)}
                </p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-0.5">
                <p className="type-label-m text-text-primary">{peso(p.amountCentavos)}</p>
                <p className="type-body-xs text-text-secondary">{p.orders === 1 ? "1 order" : `${p.orders} orders`}</p>
              </div>
            </div>
            <div>{view.account}</div>
            <div className={cn(tab !== "in_progress" && "border-t border-border-default pt-3")}>{view.end}</div>
          </li>
        );
      })}
    </ul>
  );
}

function Empty({ view, pastTheEnd }: { view: ListView<PayoutTab>; pastTheEnd: boolean }) {
  if (pastTheEnd) return <EmptyList icon="wallet" title={`There's nothing on page ${view.page}`} message="The payouts fit on fewer pages." action={{ label: "Go to page 1", to: payoutsHref({ ...view, page: 1 }) }} />;
  return <EmptyList icon="wallet" {...payoutsEmptyText(view)} action={view.q ? { label: "Clear the search", to: payoutsHref({ ...view, q: "", page: 1 }) } : undefined} />;
}

function Loading() {
  return (
    <div aria-busy="true">
      <p role="status" className="sr-only">
        Loading the payouts…
      </p>
      <Skeleton className="h-80 rounded-xl" />
    </div>
  );
}
