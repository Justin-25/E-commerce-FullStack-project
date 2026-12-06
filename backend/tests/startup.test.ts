import type { Logger } from "pino";
import { describe, expect, it, vi } from "vitest";
import { runBeforeListen } from "../src/lib/startup.js";

const fakeLogger = () => ({ error: vi.fn(), warn: vi.fn() });
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("start-up tasks (before the server answers)", () => {
  it("runs them one after another, each finished before the next starts", async () => {
    const log: string[] = [];
    const task = (name: string) => ({
      name,
      run: async () => {
        log.push(`${name} start`);
        await wait(5);
        log.push(`${name} end`);
      }
    });
    await runBeforeListen([task("a"), task("b")], fakeLogger() as unknown as Logger);
    expect(log).toEqual(["a start", "a end", "b start", "b end"]);
  });

  it("a failing task is logged and the server still starts (the next task still runs)", async () => {
    const logger = fakeLogger();
    const next = vi.fn(async () => {});
    await runBeforeListen(
      [
        { name: "the demo deals renewal", run: () => Promise.reject(new Error("database down")) },
        { name: "next", run: next }
      ],
      logger as unknown as Logger
    );
    expect(logger.error).toHaveBeenCalledWith({ err: expect.objectContaining({ message: "database down" }) }, "the demo deals renewal failed at start-up");
    expect(next).toHaveBeenCalledOnce();
  });

  it("a slow task doesn't hold the server back longer than the time limit", async () => {
    const logger = fakeLogger();
    let finished = false;
    const started = Date.now();
    await runBeforeListen([{ name: "slow", run: () => wait(500).then(() => (finished = true)) }], logger as unknown as Logger, 20);
    expect(Date.now() - started).toBeLessThan(400);
    expect(finished).toBe(false);
    expect(logger.warn).toHaveBeenCalledWith({ timeoutMs: 20 }, "slow is slow at start-up; starting anyway");
  });
});
