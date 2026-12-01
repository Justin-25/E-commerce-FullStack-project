// "Waking up the server…" (F1b). The API runs on Render's free plan, which sleeps after 15 minutes without visitors;
// the first request then waits about 35 seconds. Every API request goes through watchRequest(): if one is still
// waiting after SLOW_AFTER_MS, and the API hasn't answered anything for AWAKE_FOR_MS (so it may really be asleep),
// the notice shows until that request ends. A slow answer while the API is clearly awake (an AI reply, an upload)
// never shows it.

export const SLOW_AFTER_MS = 5_000;
/** Render sleeps after 15 idle minutes; an answer more recent than this means the server is awake. */
export const AWAKE_FOR_MS = 14 * 60_000;

let lastAnswerAt: number | null = null;
let waiting = 0;
const listeners = new Set<() => void>();
const emit = () => {
  for (const listener of listeners) listener();
};

/** Watches one request (a fetch promise) and returns it unchanged. */
export function watchRequest<T>(request: Promise<T>): Promise<T> {
  let counted = false;
  const timer = setTimeout(() => {
    if (lastAnswerAt !== null && Date.now() - lastAnswerAt < AWAKE_FOR_MS) return;
    counted = true;
    waiting++;
    emit();
  }, SLOW_AFTER_MS);
  const settle = (answered: boolean) => {
    clearTimeout(timer);
    if (answered) lastAnswerAt = Date.now();
    if (counted) {
      waiting--;
      emit();
    }
  };
  request.then(
    () => settle(true),
    () => settle(false)
  );
  return request;
}

/** For useSyncExternalStore. */
export function subscribeServerWaking(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const isServerWaking = (): boolean => waiting > 0;

/** Tests only: forget earlier answers. */
export function resetServerWake(): void {
  lastAnswerAt = null;
  waiting = 0;
  emit();
}
