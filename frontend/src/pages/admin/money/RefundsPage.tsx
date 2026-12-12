import { useMemo, useState, type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { LinkTabs } from "@/components/ui/LinkTabs";
import { PrevNext } from "@/components/ui/PrevNext";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { peso } from "@/lib/money";
import { showingText } from "@/pages/seller/products/productsState";
import { AdminLoadError } from "../parts/AdminLoadError";
import { EmptyList } from "../parts/EmptyList";
import { ListSearch } from "../parts/ListSearch";
import { parseListView, type ListView } from "../parts/listView";
import { useRefunds } from "./moneyApi";
import { MoneyTop } from "./MoneyParts";
import {
  isUnrecorded,
  lastErrorText,
  needPersonTitle,
  REFUND_TAB_LABEL,
  REFUND_TABS,
  refundCount,
  refundsEmptyText,
  refundsHref,
  refundWhat,
  refundWhen,
  sentText,
  type RefundList,
  type RefundRow,
  type RefundTab
} from "./moneyState";
import { MarkRefundedModal, RetryModal } from "./RefundModals";

/**
 * /admin/money/refunds (Figma "Admin Refunds — Desktop", Finance only): refunds PayMongo kept refusing for 3 days, the
 * oldest first, then the ones still retried every hour, and the sent ones. "Try again now" asks PayMongo once more;
 * "Mark as refunded" records a refund made in PayMongo's dashboard (checked with PayMongo) or another transfer.
 */
export default function RefundsPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const view = useMemo(() => parseListView(params, REFUND_TABS), [params]);
  const list = useRefunds(view);
  const data = list.data;
  const needPerson = data?.counts.needsPerson;

  if (!data && list.isError) return <AdminLoadError error={list.error} what="the refunds" onRetry={() => void list.refetch()} />;
  return (
    <>
      <MoneyTop current="refunds" needPerson={needPerson} />
      {needPerson ? (
        <Alert tone="warning" title={needPersonTitle(needPerson)}>
          PayMongo refused {needPerson === 1 ? "it" : "them"} for 3 days, and the {needPerson === 1 ? "buyer was" : "buyers were"} told our team is sending the refund by hand. Try again, or refund it in PayMongo's dashboard (or by another
          transfer) and mark it here: the buyer is emailed.
        </Alert>
      ) : null}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
        <LinkTabs
          label="Refunds by status"
          className="min-w-0 lg:flex-1"
          countOnPhones
          tabs={REFUND_TABS.map((tab) => ({ key: tab, to: refundsHref({ tab, q: view.q, page: 1 }), label: REFUND_TAB_LABEL[tab], count: refundCount(tab, data?.counts), current: tab === view.tab }))}
        />
        <ListSearch label="Search order number or email" q={view.q} onSearch={(q) => void navigate(refundsHref({ ...view, q, page: 1 }))} />
      </div>
      {data ? <Results view={view} data={data} busy={list.isPlaceholderData} /> : <Loading />}
    </>
  );
}

type Deciding = { what: "retry" | "refunded"; refund: RefundRow; open: boolean; /** A fresh form each time one opens. */ n: number };

function Results({ view, data, busy }: { view: ListView<RefundTab>; data: RefundList; busy: boolean }) {
  const [deciding, setDeciding] = useState<Deciding | null>(null);
  const decide = (what: Deciding["what"], refund: RefundRow) => setDeciding((d) => ({ what, refund, open: true, n: (d?.n ?? 0) + 1 }));
  const close = () => setDeciding((d) => d && { ...d, open: false });

  const buttons = (r: RefundRow): ReactNode => {
    if (r.status === "SENT") return null;
    const named = <span className="sr-only"> {r.order.number}</span>;
    return (
      <div className="flex flex-wrap justify-end gap-1.5">
        {!isUnrecorded(r) && (
          <Button variant="outline" size="s" icon="rotate-ccw" onClick={() => decide("retry", r)}>
            Try again now{named}
          </Button>
        )}
        {/* Only one that needs a person: the job could be sending a retrying one at this moment. */}
        {r.status === "FAILED" && (
          <Button variant="secondary" size="s" icon="check" onClick={() => decide("refunded", r)}>
            Mark as refunded{named}
          </Button>
        )}
      </div>
    );
  };

  return (
    <>
      <p role="status" className="sr-only">
        {view.q && !busy ? `${data.totalItems === 1 ? "1 refund" : `${data.totalItems} refunds`} found` : ""}
      </p>
      {data.items.length === 0 ? (
        <Empty view={view} pastTheEnd={data.totalItems > 0} />
      ) : (
        <div aria-busy={busy || undefined} className={cn("@container flex flex-col gap-4 transition-opacity duration-150", busy && "opacity-60")}>
          <Table rows={data.items} tab={view.tab} buttons={buttons} />
          <Cards rows={data.items} tab={view.tab} buttons={buttons} />
          {view.tab === "needs_person" && (
            <p className="type-body-xs text-text-secondary">
              A refund PayMongo shows but we never recorded (made in its dashboard) can't be tried again: mark it refunded with that refund's id.
            </p>
          )}
          <div className="flex flex-col items-center gap-3 sm:flex-row sm:justify-between">
            <p className="type-body-s text-text-secondary">{showingText(data)}</p>
            <PrevNext label="Refund pages" page={view.page} totalPages={data.totalPages} href={(page) => refundsHref({ ...view, page })} />
          </div>
        </div>
      )}
      {/* Outside the list: the refund leaves it once it's decided, and the Modal still has the result to say. */}
      {deciding?.what === "retry" && <RetryModal key={deciding.n} refund={deciding.refund} open={deciding.open} onClose={close} />}
      {deciding?.what === "refunded" && <MarkRefundedModal key={deciding.n} refund={deciding.refund} open={deciding.open} onClose={close} />}
    </>
  );
}

const LIST_NAME: Record<RefundTab, string> = {
  needs_person: "Refunds that need a person, the oldest first",
  retrying: "Refunds being retried, the next try first",
  sent: "Sent refunds, the newest first"
};
type ListProps = { rows: RefundRow[]; tab: RefundTab; buttons: (r: RefundRow) => ReactNode };

/** What went wrong (and the next try), or how the money went back. */
const outcome = (r: RefundRow) => (r.status === "SENT" ? sentText(r) : lastErrorText(r));

function TwoLines({ title, detail, strong = true }: { title: string; detail: string | null; strong?: boolean }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <p className={cn("break-words text-text-primary", strong ? "type-label-s" : "type-body-s")}>{title}</p>
      {detail && <p className="type-body-xs break-words text-text-secondary">{detail}</p>}
    </div>
  );
}

/** Figma's table: its fixed columns are about 900 px wide plus the buyer, so it needs a list about 1050 px wide (66rem). */
function Table({ rows, tab, buttons }: ListProps) {
  const th = "px-2 py-3 type-label-xs text-text-secondary";
  const sent = tab === "sent";
  return (
    <div className="hidden overflow-hidden rounded-xl border border-border-default bg-bg-page @min-[66rem]:block">
      <table className="w-full table-fixed border-collapse text-left">
        <caption className="sr-only">{LIST_NAME[tab]}</caption>
        <thead className="bg-bg-subtle">
          <tr className="border-b border-border-default">
            <th scope="col" className={cn(th, "w-36 pl-5")}>
              Order
            </th>
            <th scope="col" className={th}>
              Buyer
            </th>
            <th scope="col" className={cn(th, "w-46")}>
              Refund
            </th>
            <th scope="col" className={cn(th, "w-24 text-right")}>
              Amount
            </th>
            <th scope="col" className={cn(th, "pl-6", sent ? "w-90 pr-5" : "w-48")}>
              {sent ? "How it was sent" : "Last error"}
            </th>
            {!sent && (
              <th scope="col" className={cn(th, tab === "retrying" ? "w-42" : "w-82", "pr-5")}>
                <span className="sr-only">Actions</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-b border-border-default last:border-b-0">
              <td className="py-3.5 pr-2 pl-5">
                <TwoLines title={r.order.number} detail={refundWhen(r)} />
              </td>
              <td className="px-2 py-3.5">
                <TwoLines title={r.buyer.name} detail={r.buyer.email} />
              </td>
              <td className="px-2 py-3.5">
                <TwoLines {...refundWhat(r)} />
              </td>
              <td className="px-2 py-3.5 text-right type-body-s text-text-primary">{peso(r.amountCentavos)}</td>
              <td className={cn("py-3.5 pl-6", sent ? "pr-5" : "pr-2")}>
                <TwoLines {...outcome(r)} strong={false} />
              </td>
              {!sent && <td className="py-3.5 pr-5 pl-2">{buttons(r)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Phones and narrow windows (Figma has no phone frame for Admin): a card per refund. */
function Cards({ rows, tab, buttons }: ListProps) {
  return (
    <ul aria-label={LIST_NAME[tab]} className="flex flex-col gap-3 @min-[66rem]:hidden">
      {rows.map((r) => {
        const what = refundWhat(r);
        return (
          <li key={r.id} className="flex flex-col gap-3 rounded-xl border border-border-default bg-bg-page p-4">
            <div className="flex items-start justify-between gap-3">
              <TwoLines title={r.order.number} detail={refundWhen(r)} />
              <p className="shrink-0 type-label-m text-text-primary">{peso(r.amountCentavos)}</p>
            </div>
            <TwoLines title={r.buyer.name} detail={r.buyer.email} strong={false} />
            <TwoLines title={what.title} detail={what.detail} strong={false} />
            <div className="border-t border-border-default pt-3">
              <p className="pb-0.5 type-label-xs text-text-secondary">{tab === "sent" ? "How it was sent" : "Last error"}</p>
              <TwoLines {...outcome(r)} strong={false} />
            </div>
            {buttons(r)}
          </li>
        );
      })}
    </ul>
  );
}

function Empty({ view, pastTheEnd }: { view: ListView<RefundTab>; pastTheEnd: boolean }) {
  if (pastTheEnd) return <EmptyList icon="rotate-ccw" title={`There's nothing on page ${view.page}`} message="The refunds fit on fewer pages." action={{ label: "Go to page 1", to: refundsHref({ ...view, page: 1 }) }} />;
  return <EmptyList icon="rotate-ccw" {...refundsEmptyText(view)} action={view.q ? { label: "Clear the search", to: refundsHref({ ...view, q: "", page: 1 }) } : undefined} />;
}

function Loading() {
  return (
    <div aria-busy="true">
      <p role="status" className="sr-only">
        Loading the refunds…
      </p>
      <Skeleton className="h-80 rounded-xl" />
    </div>
  );
}
