import { useSyncExternalStore } from "react";
import { isServerWaking, subscribeServerWaking } from "@/api/serverWake";
import { Icon } from "@/components/icons/Icon";

/**
 * Figma "Waking up — Desktop / Mobile" (F1b): a navy notice at the bottom (above the phone tab bar) while the free API
 * server wakes up (rules in api/serverWake.ts). The status region is always on the page, so screen readers announce
 * the text once when it appears; it leaves by itself when the server answers.
 */
export function WakeNotice() {
  const waking = useSyncExternalStore(subscribeServerWaking, isServerWaking, () => false);
  return (
    <div role="status" className="vd-wake pointer-events-none fixed inset-x-0 z-40 flex justify-center px-4">
      {waking && (
        <div className="vd-wake-box pointer-events-auto flex w-full max-w-[460px] items-center gap-3 rounded-lg bg-bg-inverse px-4 py-3 shadow-lg">
          <Icon name="clock" size={18} className="text-icon-inverse" />
          <p className="flex flex-col gap-0.5">
            <span className="type-label-s text-text-inverse">Waking up the server…</span>
            <span className="type-body-xs text-text-inverse-muted">
              Vendora runs on free hosting that sleeps when idle, so the first visit takes about 30 seconds.
            </span>
          </p>
        </div>
      )}
    </div>
  );
}
