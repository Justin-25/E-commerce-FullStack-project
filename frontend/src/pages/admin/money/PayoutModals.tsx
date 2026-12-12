import { useState } from "react";
import { CopyButton } from "@/components/ui/CopyButton";
import { FormField } from "@/components/ui/FormField";
import { TextAreaField } from "@/components/ui/TextAreaField";
import { peso } from "@/lib/money";
import { DecisionModal } from "../parts/DecisionModal";
import { usePayoutActions } from "./moneyApi";
import { ACCOUNT_CHANGED_REASON, accountMethod, checkReason, checkReference, payoutAccountText, REASON_MAX, spacedNumber, type PayoutAccount, type PayoutRow } from "./moneyState";

type Props = { payout: PayoutRow; open: boolean; onClose: () => void };

/**
 * Figma "Mark Payout Paid Modal": the account the money went to (in full if "Show account" is on) and the transfer's
 * reference, which the seller sees. The API asks "Confirm it's you" before it counts.
 */
export function MarkPaidModal({ payout, account, open, onClose }: Props & { account: PayoutAccount | undefined }) {
  const actions = usePayoutActions();
  const [reference, setReference] = useState("");
  const [error, setError] = useState<string>();
  const store = payout.store.name;
  return (
    <DecisionModal
      open={open}
      onClose={onClose}
      icon={null}
      size="l"
      title={`Mark ${payout.reference} as paid`}
      description={
        payout.accountChanged
          ? `The seller changed their account after this payout was made. Mark it paid only if you already sent the ${peso(payout.amountCentavos)} to ${store}'s old account (${payoutAccountText(payout)}).`
          : `${peso(payout.amountCentavos)} to ${store}. Mark it paid only after the money was sent.`
      }
      confirmLabel="Mark paid"
      why="mark this payout paid"
      check={() => {
        const problem = checkReference(reference);
        setError(problem);
        return !problem;
      }}
      run={() => actions.markPaid(payout.id, reference.trim())}
      done={() => ({ title: `${payout.reference} is marked paid`, message: `${store} was emailed, and the reference shows in their payout history.` })}
      refusedTitle="We didn't mark it paid"
      onRefused={actions.refresh}
      onInvalid={(err) => {
        const message = err.field("transferReference");
        if (message) setError(message);
        return message !== undefined;
      }}
    >
      {!payout.accountChanged && (
        <dl className="flex flex-col gap-2.5 rounded-xl border border-border-default bg-bg-subtle p-4">
          {account ? (
            <>
              <Fact label="Method" value={accountMethod(account)} />
              <Fact label="Account name" value={account.accountName} />
              <Fact label="Number" value={spacedNumber(account.accountNumber)} copy={account.accountNumber} />
            </>
          ) : (
            <Fact label="Account" value={payoutAccountText(payout)} />
          )}
        </dl>
      )}
      <FormField
        label="Transfer reference"
        helper="From the bank or GCash receipt. The seller sees it in their payout history."
        value={reference}
        error={error}
        maxLength={100}
        autoComplete="off"
        onChange={(e) => {
          setReference(e.target.value);
          setError(undefined);
        }}
      />
    </DecisionModal>
  );
}

function Fact({ label, value, copy }: { label: string; value: string; copy?: string }) {
  return (
    <div className="flex items-center gap-3">
      <dt className="shrink-0 type-body-s text-text-secondary">{label}</dt>
      <dd className="flex min-w-0 flex-1 items-center justify-end gap-2 text-right type-label-m text-text-primary">
        <span className="min-w-0 break-words">{value}</span>
        {copy && <CopyButton value={copy} label="Copy the account number" copied="Account number copied" />}
      </dd>
    </div>
  );
}

/** "Mark failed" (Figma has only its button): why, for the seller, and what happens to the money. */
export function MarkFailedModal({ payout, open, onClose }: Props) {
  const actions = usePayoutActions();
  const [reason, setReason] = useState(payout.accountChanged ? ACCOUNT_CHANGED_REASON : "");
  const [error, setError] = useState<string>();
  const store = payout.store.name;
  const amount = peso(payout.amountCentavos);
  const next = payout.accountChanged ? "It's paid again to the new account once Support has checked it." : "It's paid again with their next payout.";
  return (
    <DecisionModal
      open={open}
      onClose={onClose}
      tone="danger"
      size="l"
      title={`Mark ${payout.reference} as failed?`}
      description={`Only if the money wasn't sent, or came back. The ${amount} goes back to ${store}'s balance. ${next}`}
      confirmLabel="Mark failed"
      why="mark this payout failed"
      check={() => {
        const problem = checkReason(reason);
        setError(problem);
        return !problem;
      }}
      run={() => actions.markFailed(payout.id, reason.trim())}
      done={() => ({ title: `${payout.reference} is marked failed`, message: `The ${amount} is back in ${store}'s balance, and the seller was emailed the reason.` })}
      refusedTitle="We didn't mark it failed"
      onRefused={actions.refresh}
      onInvalid={(err) => {
        const message = err.field("reason");
        if (message) setError(message);
        return message !== undefined;
      }}
    >
      <TextAreaField
        label="Why it failed"
        helper="The seller reads this in their email and payout history."
        value={reason}
        error={error}
        maxLength={REASON_MAX}
        onChange={(e) => {
          setReason(e.target.value);
          setError(undefined);
        }}
      />
    </DecisionModal>
  );
}
