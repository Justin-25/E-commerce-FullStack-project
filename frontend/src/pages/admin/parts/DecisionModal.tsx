import { useState, type ReactNode } from "react";
import { ApiError } from "@/api/client";
import type { IconName } from "@/components/icons/Icon";
import { Alert } from "@/components/ui/Alert";
import type { ButtonVariant } from "@/components/ui/buttonStyles";
import { Modal, type ModalTone } from "@/components/ui/Modal";
import { ConfirmFields } from "@/pages/account/security/ConfirmFields";
import { problem } from "@/pages/account/security/securityApi";
import { useConfirmGate } from "@/pages/account/security/useConfirmGate";

type Result = { tone: ModalTone; title: string; message: string; /** The API said yes (even if what followed didn't work out). */ decided: boolean };

export type DecisionModalProps<T> = {
  open: boolean;
  /** Closed (cancelled, or after reading the result). `decided`: the action went through. */
  onClose: (decided: boolean) => void;
  title: string;
  description?: ReactNode;
  tone?: ModalTone;
  icon?: IconName | null;
  size?: "m" | "l";
  confirmLabel: string;
  confirmVariant?: ButtonVariant;
  cancelLabel?: string;
  /** "approve this seller": finishes "To …, enter the 6-digit code…" when the API wants "Confirm it's you" first. */
  why: string;
  /** Checks the fields in `children` before sending; false keeps the Modal open (the fields show their errors). */
  check?: () => boolean;
  run: () => Promise<T>;
  /** What the Modal says once it's done (`tone`: when the answer isn't good news, "PayMongo refused it again"). */
  done: (result: T) => { title: string; message: string; tone?: ModalTone };
  /** The title of a refusal (409: another admin was faster, the seller changed something…); the API says why. */
  refusedTitle: string;
  /** A refusal means the page is out of date: fetch it again. */
  onRefused?: () => void;
  /** The API's message for a field in `children` (400, or a 409 about one: "This store name is taken"): return true when a field shows it. */
  onInvalid?: (err: ApiError) => boolean;
  /** The decision's own fields: a note, a reason, a reference number. */
  children?: ReactNode;
};

/**
 * One admin decision in the shared Modal (project rule), start to finish: what will happen, with its fields; "Confirm
 * it's you" when the API asks for it (the same Modal, then the decision goes on by itself); and the result. A refusal
 * says why and refreshes the page behind; any other failure stays here, so nothing typed is lost.
 */
export function DecisionModal<T>({ open, onClose, title, description, tone, icon, size, confirmLabel, confirmVariant, cancelLabel, why, check, run, done, refusedTitle, onRefused, onInvalid, children }: DecisionModalProps<T>) {
  const gate = useConfirmGate(why);
  const [running, setRunning] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  // A fresh start each time it opens (not when it closes: its words would change while it fades out).
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      gate.modal.setOpen(false);
      setFailed(null);
      setResult(null);
    }
  }
  const attempt = (confirmed: boolean) => {
    setFailed(null);
    setRunning(true);
    run()
      .then((r) => setResult({ tone: "success", decided: true, ...done(r) }))
      .catch((err: unknown) => {
        // Asked once per decision: if the API still isn't satisfied after that, it says so instead of asking for ever.
        if (err instanceof ApiError && err.code === "REAUTH_REQUIRED" && !confirmed) return gate.ask(() => attempt(true));
        if (err instanceof ApiError && (err.status === 400 || err.status === 409) && onInvalid?.(err)) return;
        if (err instanceof ApiError && err.status === 409) {
          setResult({ tone: "danger", decided: false, title: refusedTitle, message: err.message });
          return onRefused?.();
        }
        setFailed(problem(err));
      })
      .finally(() => setRunning(false));
  };

  // One <Modal> whose words change, so it doesn't close and open again between the steps (and focus stays inside).
  const onOpenChange = (next: boolean) => !next && onClose(result?.decided ?? false);
  if (result) return <Modal open={open} onOpenChange={onOpenChange} tone={result.tone} title={result.title} description={result.message} />;
  const m = gate.modal;
  if (m.open && m.failure) return <Modal open={open} onOpenChange={onOpenChange} tone="danger" title="That didn't work" description={m.failure} />;
  if (m.open) {
    return (
      <Modal open={open} onOpenChange={onOpenChange} icon="lock" title="Confirm it's you" description={m.description} formId={m.formId} busy={m.busy}>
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
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      tone={tone}
      icon={icon}
      size={size}
      confirmLabel={confirmLabel}
      confirmVariant={confirmVariant}
      cancelLabel={cancelLabel}
      busy={running || gate.asking}
      onConfirm={() => (check?.() ?? true) && attempt(false)}
    >
      {children}
      {failed && (
        <Alert tone="danger" role="alert" title="That didn't work">
          {failed}
        </Alert>
      )}
    </Modal>
  );
}
