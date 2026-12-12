import { useState } from "react";
import type { ApiError } from "@/api/client";
import { FormField } from "@/components/ui/FormField";
import { RadioCards } from "@/components/ui/RadioCards";
import { peso } from "@/lib/money";
import { DecisionModal } from "../parts/DecisionModal";
import { useRefundActions } from "./moneyApi";
import { checkNote, checkReference, checkRefundId, NOTE_MAX, paidWith, unrecordedId, type ByHand, type RefundRow } from "./moneyState";

type Props = { refund: RefundRow; open: boolean; onClose: () => void };

/** "Try again now" (Figma has only its button): one try right away, then how it went. */
export function RetryModal({ refund, open, onClose }: Props) {
  const actions = useRefundActions();
  const { number } = refund.order;
  const amount = peso(refund.amountCentavos);
  return (
    <DecisionModal
      open={open}
      onClose={onClose}
      icon="rotate-ccw"
      title={`Try ${number}'s refund again now?`}
      description={`PayMongo is asked once more to send ${amount} back to ${refund.buyer.name} (${paidWith(refund)}). First we check that it wasn't refunded there already.`}
      confirmLabel="Try again now"
      why="try this refund again"
      run={() => actions.retry(refund.id)}
      done={({ result, refund: now }) =>
        result === "sent"
          ? { title: "The refund is sent", message: `${amount} is on its way back to ${refund.buyer.name}, who was emailed.` }
          : {
              tone: "danger",
              title: "PayMongo refused it again",
              message: `${now.lastError ? `It said: “${now.lastError}”. ` : ""}${now.status === "FAILED" ? "The refund still needs a person: try later, or refund it another way and mark it here." : "It's tried again every hour by itself."}`
            }
      }
      refusedTitle="We didn't try it"
      onRefused={actions.refresh}
    />
  );
}

type Via = ByHand["via"];
type Errors = { providerRefundId?: string; reference?: string; note?: string };

/**
 * Figma "Mark Refunded Modal": a refund made in PayMongo's dashboard (its id, which the API checks with PayMongo: this
 * payment, the same amount), or another transfer with its reference. When PayMongo already shows a refund we didn't
 * record, its id is filled in.
 */
export function MarkRefundedModal({ refund, open, onClose }: Props) {
  const actions = useRefundActions();
  const [via, setVia] = useState<Via>("PAYMONGO_DASHBOARD");
  const [refundId, setRefundId] = useState(() => unrecordedId(refund));
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const { number } = refund.order;
  const amount = peso(refund.amountCentavos);

  const body = (): ByHand =>
    via === "PAYMONGO_DASHBOARD" ? { via, providerRefundId: refundId.trim() } : { via, reference: reference.trim(), ...(note.trim() ? { note: note.trim() } : {}) };
  const check = () => {
    const found: Errors = via === "PAYMONGO_DASHBOARD" ? { providerRefundId: checkRefundId(refundId) } : { reference: checkReference(reference), note: checkNote(note) };
    setErrors(found);
    return !Object.values(found).some(Boolean);
  };
  /** The API's own checks, like "That refund is ₱500; this one is ₱549.", next to the field they're about. */
  const onInvalid = (err: ApiError) => {
    const found: Errors = { providerRefundId: err.field("providerRefundId"), reference: err.field("reference"), note: err.field("note") };
    setErrors(found);
    return Object.values(found).some(Boolean);
  };
  return (
    <DecisionModal
      open={open}
      onClose={onClose}
      icon={null}
      size="l"
      title={`Mark ${number}'s refund as refunded`}
      description={`${amount} to ${refund.buyer.name} (paid with ${paidWith(refund)}). They get an email that it's sent.`}
      confirmLabel="Mark as refunded"
      why="mark this refund as refunded"
      check={check}
      run={() => actions.markRefunded(refund.id, body())}
      done={() => ({ title: "Marked as refunded", message: `${refund.buyer.name} was emailed that the ${amount} for ${number} is sent.` })}
      refusedTitle="We didn't mark it"
      onRefused={actions.refresh}
      onInvalid={onInvalid}
    >
      <RadioCards<Via>
        legend="How was it refunded?"
        value={via}
        onChange={(v) => {
          setVia(v);
          setErrors({});
        }}
        options={[
          { value: "PAYMONGO_DASHBOARD", title: "In PayMongo's dashboard", description: "Enter PayMongo's refund id: we check it with PayMongo (this payment, the same amount)." },
          { value: "OTHER_TRANSFER", title: "Another transfer", description: "e.g. GCash to the buyer: enter its reference, and a note if it helps." }
        ]}
      />
      {via === "PAYMONGO_DASHBOARD" ? (
        <FormField
          key="id"
          label="PayMongo refund id"
          helper="Starts with ref_. In PayMongo: Payments → the payment → Refunds."
          value={refundId}
          error={errors.providerRefundId}
          maxLength={64}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          onChange={(e) => {
            setRefundId(e.target.value);
            setErrors({});
          }}
        />
      ) : (
        <>
          <FormField
            key="reference"
            label="Transfer reference"
            helper="From the bank or GCash receipt. The buyer sees it in their email."
            value={reference}
            error={errors.reference}
            maxLength={100}
            autoComplete="off"
            onChange={(e) => {
              setReference(e.target.value);
              setErrors((x) => ({ ...x, reference: undefined }));
            }}
          />
          <FormField
            key="note"
            label="Note (optional)"
            helper="For the audit log only."
            value={note}
            error={errors.note}
            maxLength={NOTE_MAX}
            autoComplete="off"
            onChange={(e) => {
              setNote(e.target.value);
              setErrors((x) => ({ ...x, note: undefined }));
            }}
          />
        </>
      )}
    </DecisionModal>
  );
}
