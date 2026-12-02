import { useEffect, useState } from "react";

/**
 * Whole seconds left until `until` (a Date.now() time), updated every second; 0 once it's passed or when `until` is
 * null. For the sign-in pause ("Try again in 14:59") and "Resend in 0:42".
 */
export function useCountdown(until: number | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (until === null) return;
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0); // the clock may be stale if `until` was set long after this hook started
    const timer = setInterval(() => {
      tick();
      if (Date.now() >= until) clearInterval(timer);
    }, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [until]);
  return until === null ? 0 : Math.max(0, Math.ceil((until - now) / 1000));
}
