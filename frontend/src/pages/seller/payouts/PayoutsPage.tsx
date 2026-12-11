import * as Menu from "@radix-ui/react-dropdown-menu";
import { useId, useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { ApiError } from "@/api/client";
import { Icon, type IconName } from "@/components/icons/Icon";
import { PageActions } from "@/components/layout/PageActions";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button, ButtonLink } from "@/components/ui/Button";
import { buttonClass } from "@/components/ui/buttonStyles";
import { Modal, type ModalTone } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { peso } from "@/lib/money";
import { formatDate } from "@/lib/time";
import { LoadError } from "@/pages/account/security/parts";
import { CARD } from "../onboarding/OnboardingParts";
import { StatCard } from "../parts/StatCard";
import { showingText } from "../products/productsState";
import { downloadStatement, useRequestPayout, useSellerPayouts } from "./payoutsApi";
import {
  accountView,
  feesText,
  monthName,
  ordersText,
  parsePage,
  payoutDetail,
  payoutsHref,
  payoutStatus,
  requestedText,
  requestText,
  scheduleRule,
  statCards,
  statementMonths,
  type AccountTone,
  type PayoutRow,
  type SellerPayouts
} from "./payoutsState";

/**
 * /seller/payouts (Figma "Payouts — Desktop"; phones and narrow windows get cards, decided 2026-12-12): what's
 * available now, what's waiting for delivery plus 7 days, and what was paid out this month; the payout account and how
 * payouts work; the history (its page lives in the address) and monthly statements. "Request payout" asks first in the
 * shared Modal and shows the result there. Payouts also go out by themselves every Monday.
 */
export default function PayoutsPage() {
  const [params] = useSearchParams();
  const page = parsePage(params);
  const payouts = useSellerPayouts(page);
  const data = payouts.data;
  const [asking, setAsking] = useState(false);
  const reasonId = useId();
  // Not `disabled`: the button stays focusable, so screen readers find it with its reason (the note under "Available
  // now") and focus can go back to it when the Modal closes after a payout.
  const off = !data?.canRequest;
  return (
    <>
      <PageActions>
        <Button variant="primary" size="m" icon="wallet" aria-disabled={off || undefined} aria-describedby={data && off ? reasonId : undefined} onClick={() => !off && setAsking(true)}>
          Request payout
        </Button>
      </PageActions>
      {data ? (
        <>
          <Payouts data={data} page={page} reasonId={reasonId} busy={payouts.isPlaceholderData} />
          <RequestModal data={data} open={asking} onOpenChange={setAsking} />
        </>
      ) : payouts.isError ? (
        <LoadError what="your payouts" onRetry={() => void payouts.refetch()} />
      ) : (
        <Loading />
      )}
    </>
  );
}

function Payouts({ data, page, reasonId, busy }: { data: SellerPayouts; page: number; reasonId: string; busy: boolean }) {
  return (
    <div className="@container flex flex-col gap-5 xl:gap-6">
      {/* Figma: three cards in a row; on phones one under another, so each note has room beside its badge. */}
      <section aria-label="Your balance" className="grid gap-3 sm:gap-5 @min-[44rem]:grid-cols-3">
        {statCards(data).map((s) => (
          <StatCard key={s.key} stat={s} noteId={s.key === "available" ? reasonId : undefined} />
        ))}
      </section>
      {/* Figma: side by side, each as tall as its content. */}
      <div className="grid items-start gap-5 @min-[52rem]:grid-cols-2 xl:gap-6">
        <AccountCard account={data.account} />
        <HowItWorks schedule={data.schedule} />
      </div>
      <History history={data.history} page={page} busy={busy} />
    </div>
  );
}

const TONE: Record<AccountTone, string> = {
  ok: "bg-bg-success-subtle text-icon-success",
  warn: "bg-bg-warning-subtle text-icon-warning",
  info: "bg-bg-muted text-icon-primary"
};

/** Figma "Payout account": the account, when it was verified, and "Change" (it's edited in Store settings). */
function AccountCard({ account }: { account: SellerPayouts["account"] }) {
  const titleId = useId();
  const view = accountView(account);
  return (
    <section aria-labelledby={titleId} className={cn(CARD, "flex flex-col gap-3 p-5 sm:p-6")}>
      <div className="flex min-h-8 items-center justify-between gap-3">
        <h2 id={titleId} className="type-heading-h4 text-text-primary">
          Payout account
        </h2>
        <ButtonLink to="/seller/store" variant={view.action.primary ? "primary" : "ghost"} size="s" icon={view.action.icon}>
          {view.action.label}
          {view.action.label === "Change" && <span className="sr-only"> payout account</span>}
        </ButtonLink>
      </div>
      <div className="flex items-center gap-3 py-3">
        <span aria-hidden className={cn("flex size-9 shrink-0 items-center justify-center rounded-full", TONE[view.tone])}>
          <Icon name={view.icon} size={18} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="type-label-s text-text-primary">{view.title}</p>
          <p className="type-body-xs text-text-secondary">{view.detail}</p>
        </div>
        {view.badge && <Badge variant={view.badge.variant}>{view.badge.label}</Badge>}
      </div>
    </section>
  );
}

/** Figma "How payouts work" (a grey box, no border): the fee, the 7 days, and the Monday payouts (with the next date). */
function HowItWorks({ schedule }: { schedule: SellerPayouts["schedule"] }) {
  const titleId = useId();
  const rules = [
    "Vendora keeps a 5% fee per order (0% in your first 30 days).",
    "Money is released 7 days after the buyer receives the order.",
    scheduleRule(schedule)
  ];
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-2 rounded-xl bg-bg-subtle p-5 sm:p-6">
      <h2 id={titleId} className="flex min-h-8 items-center type-heading-h4 text-text-primary">
        How payouts work
      </h2>
      <ul className="flex flex-col gap-2 type-body-s text-text-secondary">
        {rules.map((r) => (
          <li key={r} className="flex gap-2">
            <span aria-hidden>•</span>
            {r}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Figma "Payout history": a table on wide screens, cards on phones, Previous/Next, and "Download statements". */
function History({ history, page, busy }: { history: SellerPayouts["history"]; page: number; busy: boolean }) {
  const titleId = useId();
  const statement = useStatement();
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-3">
      <div className="flex min-h-8 items-center justify-between gap-3">
        <h2 id={titleId} className="type-heading-h4 text-text-primary">
          Payout history
        </h2>
        <StatementsMenu busy={statement.busy !== null} onPick={statement.start} />
      </div>
      <p role="status" className="sr-only">
        {statement.said}
      </p>
      {statement.failed && (
        <Alert
          tone="danger"
          role="alert"
          title={`We couldn't download your ${monthName(statement.failed.month, true)} statement`}
          action={
            <Button variant="outline" size="s" onClick={() => statement.failed && statement.start(statement.failed.month)}>
              Try again
            </Button>
          }
        >
          {statement.failed.message}
        </Alert>
      )}
      {history.items.length === 0 ? (
        <Empty page={page} pastTheEnd={history.totalItems > 0} />
      ) : (
        <div aria-busy={busy || undefined} className={cn("flex flex-col gap-4 transition-opacity duration-150", busy && "opacity-60")}>
          <HistoryTable rows={history.items} page={page} />
          <HistoryCards rows={history.items} />
          <div className="flex flex-col items-center gap-3 sm:flex-row sm:justify-between">
            <p className="type-body-s text-text-secondary">{showingText(history)}</p>
            <PrevNext page={page} totalPages={history.totalPages} />
          </div>
        </div>
      )}
    </section>
  );
}

/** "Download statements": busy while the file comes, then read out by name; a failure says why, with Try again. */
function useStatement() {
  const [busy, setBusy] = useState<string | null>(null);
  const [said, setSaid] = useState("");
  const [failed, setFailed] = useState<{ month: string; message: string } | null>(null);
  const start = (month: string) => {
    if (busy) return;
    setBusy(month);
    setSaid("");
    setFailed(null);
    downloadStatement(month)
      .then((filename) => setSaid(`Downloaded ${filename}`))
      .catch((e: unknown) => setFailed({ month, message: e instanceof ApiError ? e.message : "Something went wrong. Please try again." }))
      .finally(() => setBusy(null));
  };
  return { busy, said, failed, start };
}

/**
 * A menu of the last 12 months (this one so far), newest first; choosing one downloads its spreadsheet. While a file
 * comes the button says so but isn't disabled: the closing menu gives it focus back, and a disabled button would drop it.
 */
function StatementsMenu({ busy, onPick }: { busy: boolean; onPick: (month: string) => void }) {
  const months = useMemo(() => statementMonths(), []);
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger className={buttonClass({ variant: "outline", size: "s" })} aria-busy={busy || undefined}>
        {busy && <Icon name="loader" size={16} />}
        Download statements
        <Icon name="chevron-down" size={16} />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          align="end"
          sideOffset={6}
          collisionPadding={8}
          className="vd-menu z-50 max-h-(--radix-dropdown-menu-content-available-height) min-w-56 overflow-y-auto rounded-lg bg-bg-page p-1.5 shadow-lg inset-ring inset-ring-border-default"
        >
          <Menu.Label className="px-3 pt-2 pb-1 type-label-xs text-text-secondary">Choose a month</Menu.Label>
          {months.map((m) => (
            <Menu.Item
              key={m.value}
              onSelect={() => onPick(m.value)}
              className="flex h-10 cursor-pointer select-none items-center rounded-md px-3 type-body-s text-text-primary outline-none data-highlighted:bg-bg-muted"
            >
              {m.label}
            </Menu.Item>
          ))}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}

/**
 * Figma's table: Date, Reference (with where it's going, the transfer's reference or why it failed), Orders, Gross
 * sales, Fees, Amount and Status. Its fixed columns are 730 px wide plus the reference: a list about 960 px wide (60rem).
 */
function HistoryTable({ rows, page }: { rows: PayoutRow[]; page: number }) {
  const th = "px-2 py-3 type-label-xs text-text-secondary";
  const td = "px-2 py-3.5 type-body-s text-text-primary";
  return (
    <div className="hidden overflow-hidden rounded-xl border border-border-default bg-bg-page @min-[60rem]:block">
      <table className="w-full table-fixed border-collapse">
        <caption className="sr-only">Your payouts{page > 1 ? `, page ${page}` : ""}</caption>
        <thead className="bg-bg-subtle">
          <tr className="border-b border-border-default">
            <th scope="col" className={cn(th, "w-35 pl-5 text-left")}>
              Date
            </th>
            <th scope="col" className={cn(th, "text-left")}>
              Reference
            </th>
            <th scope="col" className={cn(th, "w-22.5 text-right")}>
              Orders
            </th>
            <th scope="col" className={cn(th, "w-32.5 text-right")}>
              Gross sales
            </th>
            <th scope="col" className={cn(th, "w-27.5 text-right")}>
              Fees
            </th>
            <th scope="col" className={cn(th, "w-32.5 text-right")}>
              Amount
            </th>
            <th scope="col" className={cn(th, "w-32.5 pr-5 pl-6 text-left")}>
              Status
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const status = payoutStatus(r);
            return (
              <tr key={r.id} className="border-b border-border-default last:border-b-0">
                <td className={cn(td, "pr-2 pl-5")}>{formatDate(r.createdAt)}</td>
                <td className="px-2 py-3.5">
                  <p className="truncate type-label-s text-text-primary">{r.reference}</p>
                  <p className="type-body-xs text-text-secondary">{payoutDetail(r)}</p>
                </td>
                <td className={cn(td, "text-right")}>{r.orders}</td>
                <td className={cn(td, "text-right")}>{peso(r.grossCentavos)}</td>
                <td className={cn(td, "text-right")}>{feesText(r.feesCentavos)}</td>
                <td className={cn(td, "text-right")}>{peso(r.amountCentavos)}</td>
                <td className="py-3.5 pr-5 pl-6">
                  <Badge variant={status.variant}>{status.label}</Badge>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Phones and narrow windows (decided 2026-12-12; Figma has no phone frame for Payouts): a card per payout. */
function HistoryCards({ rows }: { rows: PayoutRow[] }) {
  return (
    <ul aria-label="Your payouts" className="flex flex-col gap-3 @min-[60rem]:hidden">
      {rows.map((r) => {
        const status = payoutStatus(r);
        return (
          <li key={r.id} className="flex flex-col gap-3 rounded-xl border border-border-default bg-bg-page p-3.5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 flex-col gap-0.5">
                <p className="break-all type-label-m text-text-primary">{r.reference}</p>
                <p className="type-body-xs text-text-secondary">
                  {formatDate(r.createdAt)} · {ordersText(r.orders)}
                </p>
              </div>
              <Badge variant={status.variant}>{status.label}</Badge>
            </div>
            <p className="type-body-xs text-text-secondary">{payoutDetail(r)}</p>
            <dl className="grid grid-cols-3 gap-2 border-t border-border-default pt-3">
              <Money label="Gross sales" value={peso(r.grossCentavos)} />
              <Money label="Fees" value={feesText(r.feesCentavos)} />
              <Money label="Amount" value={peso(r.amountCentavos)} strong />
            </dl>
          </li>
        );
      })}
    </ul>
  );
}

function Money({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-0.5", strong && "text-right")}>
      <dt className="type-body-xs text-text-secondary">{label}</dt>
      <dd className={strong ? "type-label-m text-text-primary" : "type-body-s text-text-primary"}>{value}</dd>
    </div>
  );
}

/** "Previous" and "Next" (links: each page has its own address). */
function PrevNext({ page, totalPages }: { page: number; totalPages: number }) {
  if (totalPages <= 1) return null;
  const edge = (to: number, text: string, icon: IconName, on: boolean, leading: boolean) =>
    on ? (
      <ButtonLink to={payoutsHref(to)} variant="outline" size="s" icon={leading ? icon : undefined} trailingIcon={leading ? undefined : icon}>
        {text}
      </ButtonLink>
    ) : (
      <span aria-disabled="true" className={cn(buttonClass({ variant: "outline", size: "s" }), "pointer-events-none text-text-muted")}>
        {text}
      </span>
    );
  return (
    <nav aria-label="Payout history pages" className="flex gap-2">
      {edge(page - 1, "Previous", "chevron-left", page > 1, true)}
      {edge(page + 1, "Next", "chevron-right", page < totalPages, false)}
    </nav>
  );
}

function Empty({ page, pastTheEnd }: { page: number; pastTheEnd: boolean }) {
  return (
    <div className={cn(CARD, "flex flex-col items-center gap-3 px-6 py-12 text-center")}>
      <span aria-hidden className="flex size-14 items-center justify-center rounded-full bg-bg-muted text-icon-primary">
        <Icon name="wallet" size={26} />
      </span>
      <h3 className="type-heading-h4 text-text-primary">{pastTheEnd ? `There's nothing on page ${page}` : "No payouts yet"}</h3>
      <p className="max-w-md type-body-s text-text-secondary">
        {pastTheEnd ? "Your payouts fit on fewer pages." : "Money from delivered orders is paid out every Monday from ₱100, or when you request it. Each payout shows here."}
      </p>
      {pastTheEnd && (
        <ButtonLink to={payoutsHref(1)} variant="outline">
          Go to page 1
        </ButtonLink>
      )}
    </div>
  );
}

type RequestResult = { tone: ModalTone; title: string; message: string };

/**
 * "Request payout" (not in Figma; the shared Modal, CLAUDE.md): how much, and where it goes; then the result in the same
 * Modal. A refusal (another payout started meanwhile, say) gives the API's reason, and the page shows how things are now.
 */
function RequestModal({ data, open, onOpenChange }: { data: SellerPayouts; open: boolean; onOpenChange: (open: boolean) => void }) {
  const request = useRequestPayout();
  const [result, setResult] = useState<RequestResult | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const close = (next: boolean) => {
    onOpenChange(next);
    if (!next) {
      setResult(null);
      setFailed(null);
    }
  };
  const confirm = () => {
    setFailed(null);
    request.mutate(undefined, {
      onSuccess: (next) => {
        const made = next.history.items[0];
        setResult(made ? { tone: "success", ...requestedText(made, next.account) } : { tone: "success", title: "Your payout is on its way", message: "We've emailed you the details." });
      },
      onError: (err) => {
        if (err instanceof ApiError && err.status === 409) setResult({ tone: "danger", title: "We couldn't start the payout", message: err.message });
        else setFailed(err.message);
      }
    });
  };
  if (result) return <Modal open={open} onOpenChange={close} tone={result.tone} title={result.title} description={result.message} />;
  const ask = requestText(data);
  return (
    <Modal
      open={open}
      onOpenChange={close}
      icon="wallet"
      title={ask.title}
      description={ask.message}
      confirmLabel="Request payout"
      confirmVariant="primary"
      onConfirm={confirm}
      cancelLabel="Not now"
      busy={request.isPending}
    >
      {failed && (
        <Alert tone="danger" role="alert" title="We couldn't request the payout">
          {failed}
        </Alert>
      )}
    </Modal>
  );
}

function Loading() {
  return (
    <div aria-busy="true" className="@container flex flex-col gap-5 xl:gap-6">
      <p role="status" className="sr-only">
        Loading your payouts…
      </p>
      <div className="grid gap-3 sm:gap-5 @min-[44rem]:grid-cols-3">
        {[0, 1, 2].map((k) => (
          <Skeleton key={k} className="h-30 rounded-xl" />
        ))}
      </div>
      <div className="grid gap-5 @min-[52rem]:grid-cols-2 xl:gap-6">
        <Skeleton className="h-40 rounded-xl" />
        <Skeleton className="h-40 rounded-xl" />
      </div>
      <Skeleton className="h-80 rounded-xl" />
    </div>
  );
}
