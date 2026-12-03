import { useId, useRef, useState } from "react";
import { problem } from "./securityApi";
import { useConfirmItsYou } from "./useConfirmItsYou";

/**
 * "Confirm it's you" in front of one action: `ask` runs it at once if the last 10 minutes still count, otherwise after
 * the Modal (ConfirmGateModal) got a right answer. The API checks again when the action runs.
 */
export function useConfirmGate(why: string) {
  const confirm = useConfirmItsYou();
  const formId = useId();
  const action = useRef<() => void>(() => {});
  const [open, setOpen] = useState(false);
  const [failure, setFailure] = useState<string>();

  const ask = (then: () => void) => {
    if (confirm.begin.isPending) return;
    action.current = then;
    confirm.begin.mutate(undefined, {
      onSuccess: (r) => {
        if (r.confirmed) return then();
        setFailure(undefined);
        setOpen(true);
      },
      onError: (err) => {
        setFailure(problem(err));
        setOpen(true);
      }
    });
  };
  const submit = () =>
    confirm.submit(() => {
      setOpen(false);
      action.current();
    });

  return { ask, asking: confirm.begin.isPending, modal: { open, setOpen, failure, formId, submit, busy: confirm.busy, description: confirm.describe(why), fields: confirm.fields } };
}

export type ConfirmGate = ReturnType<typeof useConfirmGate>;
