import type { Logger } from "pino";

export interface StartupTask {
  name: string;
  run: () => Promise<unknown>;
}

/**
 * Runs tasks one after another before the server starts answering (server.ts), e.g. renewing the demo deals
 * after Render wakes the server. Each gets `timeoutMs`: a failed or slow task is logged and the server starts
 * anyway (a slow one keeps going in the background), so a database hiccup never keeps the site down.
 */
export async function runBeforeListen(tasks: StartupTask[], logger: Logger, timeoutMs = 10_000): Promise<void> {
  for (const task of tasks) {
    let timer: NodeJS.Timeout | undefined;
    const tooSlow = new Promise<"timeout">((resolve) => {
      timer = setTimeout(() => resolve("timeout"), timeoutMs);
    });
    const running = task.run().then(
      () => "done" as const,
      (err: unknown) => {
        logger.error({ err }, `${task.name} failed at start-up`);
        return "failed" as const;
      }
    );
    try {
      if ((await Promise.race([running, tooSlow])) === "timeout") logger.warn({ timeoutMs }, `${task.name} is slow at start-up; starting anyway`);
    } finally {
      clearTimeout(timer);
    }
  }
}
