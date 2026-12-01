import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AWAKE_FOR_MS, SLOW_AFTER_MS, isServerWaking, resetServerWake, subscribeServerWaking, watchRequest } from "./serverWake";

/** A request we answer (or fail) by hand. */
function pending() {
  let answer!: () => void;
  let fail!: () => void;
  const promise = new Promise<void>((resolve, reject) => {
    answer = resolve;
    fail = () => reject(new Error("network"));
  });
  promise.catch(() => {}); // the caller handles it in real use
  return { promise, answer, fail };
}

const flush = () => vi.advanceTimersByTimeAsync(0);

describe("the 'waking up the server' notice", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetServerWake();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows after 5 seconds without an answer and hides when the answer comes", async () => {
    const changes = vi.fn();
    const stop = subscribeServerWaking(changes);
    const r = pending();
    watchRequest(r.promise);
    await vi.advanceTimersByTimeAsync(SLOW_AFTER_MS - 1);
    expect(isServerWaking()).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(isServerWaking()).toBe(true);
    r.answer();
    await flush();
    expect(isServerWaking()).toBe(false);
    expect(changes).toHaveBeenCalledTimes(2);
    stop();
  });

  it("never shows for a quick answer", async () => {
    const r = pending();
    watchRequest(r.promise);
    r.answer();
    await vi.advanceTimersByTimeAsync(SLOW_AFTER_MS * 2);
    expect(isServerWaking()).toBe(false);
  });

  it("doesn't show for a slow answer while the server is clearly awake (an AI reply, an upload)", async () => {
    const first = pending();
    watchRequest(first.promise);
    first.answer();
    await flush();
    const slow = pending();
    watchRequest(slow.promise);
    await vi.advanceTimersByTimeAsync(SLOW_AFTER_MS * 3);
    expect(isServerWaking()).toBe(false);
    slow.answer();
    await flush();
  });

  it("shows again after 14 quiet minutes (Render may have gone to sleep)", async () => {
    const first = pending();
    watchRequest(first.promise);
    first.answer();
    await flush();
    await vi.advanceTimersByTimeAsync(AWAKE_FOR_MS);
    const later = pending();
    watchRequest(later.promise);
    await vi.advanceTimersByTimeAsync(SLOW_AFTER_MS);
    expect(isServerWaking()).toBe(true);
    later.answer();
    await flush();
    expect(isServerWaking()).toBe(false);
  });

  it("stays while any slow request is still waiting, and a failed request also ends its part", async () => {
    const a = pending();
    const b = pending();
    watchRequest(a.promise);
    watchRequest(b.promise);
    await vi.advanceTimersByTimeAsync(SLOW_AFTER_MS);
    a.fail();
    await flush();
    expect(isServerWaking()).toBe(true);
    b.answer();
    await flush();
    expect(isServerWaking()).toBe(false);
  });
});
