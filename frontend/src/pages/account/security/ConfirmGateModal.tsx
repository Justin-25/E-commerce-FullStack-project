import { Modal } from "@/components/ui/Modal";
import { ConfirmFields } from "./ConfirmFields";
import type { ConfirmGate } from "./useConfirmGate";

/** The shared Modal for a useConfirmGate. `onCancel` is for a page that can't go on without the confirmation. */
export function ConfirmGateModal({ gate, onCancel }: { gate: ConfirmGate; onCancel?: () => void }) {
  const m = gate.modal;
  const change = (open: boolean) => {
    m.setOpen(open);
    if (!open) onCancel?.();
  };
  if (m.failure) return <Modal open={m.open} onOpenChange={change} tone="danger" title="That didn't work" description={m.failure} />;
  return (
    <Modal open={m.open} onOpenChange={change} icon="lock" title="Confirm it's you" description={m.description} formId={m.formId} busy={m.busy}>
      <form
        id={m.formId}
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          m.submit();
        }}
      >
        <ConfirmFields {...m.fields} />
      </form>
    </Modal>
  );
}
