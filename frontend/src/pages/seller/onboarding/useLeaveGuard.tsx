import { useRef } from "react";
import { useBlocker } from "react-router";
import { Modal } from "@/components/ui/Modal";

/**
 * A step with changes not saved yet: leaving it (Save and exit, Back, another step, the logo) asks first, in the
 * shared Modal. `release()` lets the step's own Continue through after saving. Closing the tab isn't asked about.
 * `where` names what has the changes ("step", "page"). React Router allows one of these per page.
 */
export function useLeaveGuard(dirty: boolean, where = "step") {
  const released = useRef(false);
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty && !released.current && (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search)
  );
  const modal = (
    <Modal
      open={blocker.state === "blocked"}
      onOpenChange={(open) => {
        if (!open && blocker.state === "blocked") blocker.reset();
      }}
      tone="danger"
      title="Leave without saving?"
      description={`Your changes on this ${where} aren't saved yet.`}
      cancelLabel="Keep editing"
      confirmLabel="Leave without saving"
      onConfirm={() => {
        if (blocker.state === "blocked") blocker.proceed();
      }}
    />
  );
  return {
    modal,
    /** Call just before moving on after a successful save. */
    release: () => {
      released.current = true;
    }
  };
}
