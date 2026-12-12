import { useState, type ReactNode } from "react";
import { Icon } from "@/components/icons/Icon";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { formatWhen } from "@/lib/time";
import { problem } from "@/pages/account/security/securityApi";
import { DecisionModal } from "../parts/DecisionModal";
import { useApprovalActions } from "./approvalsApi";
import { accountText, emptyText, type AccountToCheck } from "./approvalsState";

/** A number on show belongs to one account: if the seller saves another, the row is masked again. */
const rowKey = (a: AccountToCheck) => `${a.storeId} ${a.changedAt}`;
const methodText = (a: AccountToCheck) => (a.method === "GCASH" ? "GCash" : "Bank");

/**
 * Figma "Payout Account Changes": accounts changed by sellers who were already approved. Payouts wait until Support
 * checked the number ("Show number", logged) and verified it ("Confirm it's you" first: it decides where money goes).
 */
export function PayoutAccounts({ accounts }: { accounts: AccountToCheck[] | undefined }) {
  const actions = useApprovalActions();
  const [numbers, setNumbers] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  // The account stays while the Modal closes, so its words don't change on the way out.
  const [verifying, setVerifying] = useState<{ account: AccountToCheck; open: boolean } | null>(null);

  const toggleNumber = (a: AccountToCheck) => {
    const key = rowKey(a);
    if (numbers[key]) return setNumbers((n) => Object.fromEntries(Object.entries(n).filter(([k]) => k !== key)));
    if (busy) return;
    setBusy(key);
    setFailed(null);
    actions
      .showNumber(a.storeId)
      .then((number) => setNumbers((n) => ({ ...n, [key]: number })))
      .catch((err: unknown) => setFailed(`${a.store.name}: ${problem(err)}`))
      .finally(() => setBusy(null));
  };

  if (!accounts) {
    return (
      <div aria-busy="true">
        <p role="status" className="sr-only">
          Loading the payout accounts…
        </p>
        <Skeleton className="h-64 rounded-xl" />
      </div>
    );
  }
  const row: RowView = (a) => {
    const number = numbers[rowKey(a)];
    return {
      account: number ? `${a.method === "GCASH" ? "GCash" : (a.bankName ?? "Bank")} ${number}` : accountText(a),
      buttons: (
        <>
          <Button variant="ghost" size="s" icon={number ? "eye-off" : "eye"} aria-busy={busy === rowKey(a) || undefined} onClick={() => toggleNumber(a)}>
            {number ? "Hide number" : "Show number"}
            <span className="sr-only"> of {a.store.name}</span>
          </Button>
          <Button variant="secondary" size="s" icon="check" onClick={() => setVerifying({ account: a, open: true })}>
            Verify<span className="sr-only"> {a.store.name}</span>
          </Button>
        </>
      )
    };
  };
  const v = verifying?.account;
  return (
    <section aria-label="Payout accounts to check" className="@container flex flex-col gap-4">
      {accounts.length === 0 ? (
        <Empty />
      ) : (
        <>
          <Alert title="Payouts wait until the new account is checked">
            A seller changed where their money goes (after confirming it's them; they were emailed). Check the number against their documents, then verify it.
          </Alert>
          {failed && (
            <Alert tone="danger" role="alert" title="We couldn't show the number">
              {failed}
            </Alert>
          )}
          <Table accounts={accounts} row={row} />
          <Cards accounts={accounts} row={row} />
          <p className="type-body-xs text-text-secondary">
            Verify asks you to confirm it's you first. If the seller changes the account again before you verify, it stays unverified and shows here again.
          </p>
        </>
      )}
      {v && (
        <DecisionModal
          open={verifying.open}
          onClose={() => setVerifying({ account: v, open: false })}
          icon="wallet"
          title={`Verify ${v.store.name}'s new account?`}
          description={`Payouts go to ${accountText(v)} (${v.accountName}) from now on, starting with the next one. The seller gets an email.`}
          confirmLabel="Verify account"
          why="verify this payout account"
          run={() => actions.verifyAccount(v)}
          done={() => ({ title: "Account verified", message: `${v.store.name}'s payouts go to ${accountText(v)} from now on. The seller was emailed.` })}
          refusedTitle="We didn't verify it"
          onRefused={actions.reloadAccounts}
        />
      )}
    </section>
  );
}

type RowView = (a: AccountToCheck) => { account: string; buttons: ReactNode };
const LIST_NAME = "Payout accounts to check, the oldest change first";

/** Figma's table: its fixed columns are about 810 px wide plus the store, so it needs a list about 960 px wide (60rem). */
function Table({ accounts, row }: { accounts: AccountToCheck[]; row: RowView }) {
  const th = "px-2 py-3 type-label-xs text-text-secondary";
  return (
    <div className="hidden overflow-hidden rounded-xl border border-border-default bg-bg-page @min-[60rem]:block">
      <table className="w-full table-fixed border-collapse text-left">
        <caption className="sr-only">{LIST_NAME}</caption>
        <thead className="bg-bg-subtle">
          <tr className="border-b border-border-default">
            <th scope="col" className={cn(th, "pl-5")}>
              Store
            </th>
            <th scope="col" className={cn(th, "w-55")}>
              New account
            </th>
            <th scope="col" className={cn(th, "w-48")}>
              Account name
            </th>
            <th scope="col" className={cn(th, "w-37.5")}>
              Changed
            </th>
            <th scope="col" className={cn(th, "w-62.5 pr-5")}>
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {accounts.map((a) => {
            const view = row(a);
            return (
              <tr key={rowKey(a)} className="border-b border-border-default last:border-b-0">
                <td className="py-3.5 pr-2 pl-5">
                  <p className="truncate type-label-s text-text-primary">{a.store.name}</p>
                  <p className="truncate type-body-xs text-text-secondary">Owner: {a.owner.name}</p>
                </td>
                <td className="px-2 py-3.5">
                  <p aria-live="polite" className="type-label-s break-words text-text-primary">
                    {view.account}
                  </p>
                  <p className="type-body-xs text-text-secondary">{methodText(a)}</p>
                </td>
                <td className="px-2 py-3.5 type-body-s break-words text-text-primary">{a.accountName}</td>
                <td className="px-2 py-3.5 type-body-xs text-text-secondary">{formatWhen(a.changedAt)}</td>
                <td className="py-3.5 pr-5 pl-2">
                  <div className="flex justify-end gap-2">{view.buttons}</div>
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
function Cards({ accounts, row }: { accounts: AccountToCheck[]; row: RowView }) {
  return (
    <ul aria-label={LIST_NAME} className="flex flex-col gap-3 @min-[60rem]:hidden">
      {accounts.map((a) => {
        const view = row(a);
        return (
          <li key={rowKey(a)} className="flex flex-col gap-3 rounded-xl border border-border-default bg-bg-page p-4">
            <div className="flex flex-col gap-0.5">
              <p className="type-label-m break-words text-text-primary">{a.store.name}</p>
              <p className="type-body-xs text-text-secondary">Owner: {a.owner.name}</p>
            </div>
            <div className="flex flex-col gap-0.5">
              <p aria-live="polite" className="type-label-s break-words text-text-primary">
                {view.account}
              </p>
              <p className="type-body-xs break-words text-text-secondary">
                {a.accountName} · changed {formatWhen(a.changedAt).replace(/^(Today|Yesterday)/, (w) => w.toLowerCase())}
              </p>
            </div>
            <div className="flex flex-wrap justify-end gap-2">{view.buttons}</div>
          </li>
        );
      })}
    </ul>
  );
}

function Empty() {
  const text = emptyText({ tab: "payout_accounts", q: "", page: 1 });
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-border-default bg-bg-page px-6 py-12 text-center">
      <span aria-hidden className="flex size-14 items-center justify-center rounded-full bg-bg-muted text-icon-primary">
        <Icon name="wallet" size={26} />
      </span>
      <h2 className="type-heading-h4 text-text-primary">{text.title}</h2>
      <p className="max-w-md type-body-s text-text-secondary">{text.message}</p>
    </div>
  );
}
