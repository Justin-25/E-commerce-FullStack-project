import type { PrismaClient } from "../../generated/prisma/client.js";
import type { KeyValueStore } from "../../lib/kv.js";
import type { Logger } from "../../lib/logger.js";
import { HOME_CACHE_KEY } from "../home/home.service.js";

/** Deals ending within this time are renewed. The job runs every 15 minutes, so a demo deal never lapses. */
export const RENEW_WITHIN_MS = 60 * 60_000;
const MANILA_UTC_OFFSET_MS = 8 * 60 * 60_000; // the Philippines is UTC+8 all year (no daylight saving)
const DAY_MS = 24 * 60 * 60_000;

/** The first midnight in Manila after `t` (16:00 UTC). */
export function nextManilaMidnight(t: Date): Date {
  const manilaDay = Math.floor((t.getTime() + MANILA_UTC_OFFSET_MS) / DAY_MS);
  return new Date((manilaDay + 1) * DAY_MS - MANILA_UTC_OFFSET_MS);
}

/**
 * Keeps the demo stores' deals running (stores.isDemo, set for the seeded stores only), so Home's "Today's deals"
 * always has a countdown: a deal that has ended, or ends within the hour, now ends at the next midnight in Manila.
 * Only the end time changes (never a price), and real sellers' deals are never touched.
 *
 * Renewing BEFORE a deal ends matters: the price-drop emails treat a deal that ended and came back as news, so
 * lapsing every night would email the same "price drop" daily. The server also runs this once when it starts,
 * before answering anyone (Render's free plan sleeps; the visitor who wakes it would otherwise see no deals).
 */
export class DemoDealService {
  constructor(private readonly deps: { prisma: PrismaClient; kv: KeyValueStore; logger?: Logger; now?: () => Date }) {}

  /** One run of the job. Returns how many demo deals were renewed and their new end. */
  async renew(): Promise<{ renewed: number; endsAt: Date }> {
    const { prisma, kv, logger } = this.deps;
    const now = this.deps.now?.() ?? new Date();
    const within = new Date(now.getTime() + RENEW_WITHIN_MS);
    const endsAt = nextManilaMidnight(within);
    // A deal = a countdown AND a crossed-out regular price (catalog/pricing.ts); compare-at prices without a
    // countdown aren't deals that end, so they're left alone.
    const renewed = await prisma.$executeRaw`
      UPDATE product_variants AS v
      SET "saleEndsAt" = ${endsAt}, "updatedAt" = ${now}
      FROM stores AS s
      WHERE s.id = v."storeId" AND s."isDemo"
        AND v."compareAtCentavos" IS NOT NULL
        AND v."saleEndsAt" IS NOT NULL AND v."saleEndsAt" < ${within}`;
    if (renewed > 0) {
      logger?.info({ renewed, endsAt }, "demo deals renewed");
      // Home keeps one answer for a minute; without this it could show the deals as over until it expires.
      await kv.delete(HOME_CACHE_KEY).catch((err: unknown) => logger?.warn({ err }, "couldn't clear the Home cache after renewing demo deals"));
    }
    return { renewed, endsAt };
  }
}
