import type { BetaContentBlockParam } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { z } from "zod";
import type { Prisma, PrismaClient } from "../../generated/prisma/client.js";
import type { AiJudge, AiJudgeResponse } from "../../lib/ai.js";
import { AiUnavailableError } from "../../lib/ai.js";
import { hmacHex, sha256Hex } from "../../lib/crypto.js";
import type { Logger } from "../../lib/logger.js";
import { formatPeso } from "../../lib/money.js";
import { audit } from "../admin/audit.js";
import { readSpecs } from "../catalog/catalog.service.js";
import { variantPricing } from "../catalog/pricing.js";
import { REPORT_REASONS } from "../moderation/reports.service.js";
import type { AiLimits } from "./limits.js";
import { LISTING_CHECK_SCHEMA, LISTING_CHECK_SYSTEM } from "./prompts.js";
import { clip } from "./tools.js";

type Tx = Prisma.TransactionClient;

/** A check scoring this or more opens an AI flag for Moderation (the listing stays live). */
export const AI_FLAG_THRESHOLD = 70;
/** A check waits this long after the last change, so five saves in a row are checked once. */
export const CHECK_DELAY_MS = 2 * 60_000;
/** Listings checked per run of the job (it runs every minute). */
export const CHECKS_PER_RUN = 5;
/** A check being run is taken again after this (the server stopped in the middle). */
const LOCK_MS = 3 * 60_000;
/** After a failed try: 5 minutes, 30 minutes, 2 hours, 6 hours, then once a day (never given up). */
export const RETRY_MS = [5 * 60_000, 30 * 60_000, 2 * 60 * 60_000, 6 * 60 * 60_000, 24 * 60 * 60_000];
/** The first two tries send the cover photo; later ones send text only (the photo may be what fails). */
const PHOTO_TRIES = 2;
/** The cover photo is shrunk to fit this many pixels (a few hundred tokens instead of ~1,600). */
const PHOTO_PX = 512;
export const CHECK_REASONS = [...REPORT_REASONS, "NONE"] as const;
export type CheckReason = (typeof CHECK_REASONS)[number];
/** The flag's reason when Claude declined to read the listing (a safety check): a person should look. */
export const AI_DECLINED = "AI_DECLINED";
const DECLINED_NOTE = "Vendora AI couldn't check this listing (its safety check declined to read it). Please look at it yourself.";

/** What a check reads: what shoppers see on the product page. */
const CONTENT = {
  status: true,
  storeId: true,
  title: true,
  description: true,
  specs: true,
  variantLabel: true,
  category: { select: { name: true, parent: { select: { name: true } } } },
  store: { select: { name: true } },
  variants: { where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: { name: true, priceCentavos: true, compareAtCentavos: true, saleEndsAt: true } },
  images: { orderBy: { sortOrder: "asc" }, take: 1, select: { url: true } }
} satisfies Prisma.ProductSelect;
type Content = Prisma.ProductGetPayload<{ select: typeof CONTENT }>;

const categoryPath = (p: Content) => (p.category.parent ? `${p.category.parent.name} › ${p.category.name}` : p.category.name);

/**
 * A fingerprint of what shoppers read: title, description, specs, category, option names, the cover photo and
 * the price band (the cheapest price, in powers of two: a check again when it roughly halves or doubles, not on
 * every small price change or deal).
 */
export function fingerprintOf(p: Content): string {
  const prices = p.variants.map((v) => v.priceCentavos);
  const band = prices.length ? Math.floor(Math.log2(Math.min(...prices))) : null;
  return sha256Hex(JSON.stringify([p.title, p.description, readSpecs(p.specs), categoryPath(p), p.variantLabel, p.variants.map((v) => v.name).sort(), p.images[0]?.url ?? null, band]));
}

/**
 * The cover photo for Claude: only our own uploads (Cloudinary, https), shrunk to 512 px as a JPEG by Cloudinary
 * itself. Anything else (the demo photos served by the app, any other address) isn't sent.
 */
export function photoForCheck(url: string | undefined): string | null {
  if (!url) return null;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null; // a relative address (the demo photos)
  }
  if (u.protocol !== "https:" || u.hostname !== "res.cloudinary.com" || !u.pathname.includes("/image/upload/")) return null;
  u.pathname = u.pathname.replace("/image/upload/", `/image/upload/c_limit,w_${PHOTO_PX},h_${PHOTO_PX}/f_jpg,q_80/`);
  return u.toString();
}

/** The listing as Claude reads it: JSON in a <listing> block, with < and > escaped so the text can't close it. */
export function listingText(p: Content, now: Date, withPhoto: boolean): string {
  const priced = p.variants.map((v) => variantPricing(v, now));
  const prices = priced.map((v) => v.priceCentavos);
  const was = priced.flatMap((v) => (v.compareAtCentavos ? [v.compareAtCentavos] : []));
  const min = prices.length ? Math.min(...prices) : null;
  const max = prices.length ? Math.max(...prices) : null;
  const listing = {
    title: p.title,
    category: categoryPath(p),
    store: p.store.name,
    description: p.description,
    specifications: readSpecs(p.specs).map((s) => `${s.label}: ${s.value}`),
    options: p.variants.length ? `${p.variantLabel}: ${p.variants.map((v) => v.name).join(", ")}` : null,
    price: min === null || max === null ? null : min === max ? formatPeso(min) : `${formatPeso(min)}–${formatPeso(max)}`,
    crossed_out_price: was.length ? formatPeso(Math.max(...was)) : null,
    photo: withPhoto ? "the cover photo is attached" : "no photo sent"
  };
  return `<listing>\n${JSON.stringify(listing, null, 1).replace(/</g, "\\u003c").replace(/>/g, "\\u003e")}\n</listing>`;
}

/** Claude's answer, checked in code (the API can't hold it to the 0–100 range or lengths). */
const verdictSchema = z.object({
  quotes: z.array(z.string()).max(10),
  note: z.string().trim().min(1).max(2000),
  reason: z.enum(CHECK_REASONS),
  risk_score: z.int().min(0).max(100)
});

const squash = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/** Only quotes really found in the listing's own words are kept (Claude can't put words in a seller's mouth). */
export function realQuotes(quotes: string[], p: Content): string[] {
  const words = squash([p.title, p.description, ...readSpecs(p.specs).flatMap((s) => [s.label, s.value]), p.variantLabel, ...p.variants.map((v) => v.name)].join("\n"));
  const kept: string[] = [];
  for (const q of quotes) {
    const t = q.trim().slice(0, 200);
    if (t.length >= 2 && words.includes(squash(t)) && !kept.includes(t)) kept.push(t);
    if (kept.length === 3) break;
  }
  return kept;
}

/**
 * Queues a check of a listing whose content may have changed, in the transaction that changed it (seller
 * Add / Edit product). Only published, active listings are checked (drafts and hidden ones are when they're
 * published or turned back on); content already checked, or already waiting, isn't queued again.
 */
export async function queueListingCheck(tx: Tx, productId: string, now: Date): Promise<void> {
  const p = await tx.product.findUnique({ where: { id: productId }, select: CONTENT });
  if (!p || p.status !== "ACTIVE") return;
  const fingerprint = fingerprintOf(p);
  const row = await tx.listingCheck.findUnique({ where: { productId }, select: { status: true, fingerprint: true, checkedFingerprint: true } });
  if (row?.checkedFingerprint === fingerprint) {
    // Unchanged, or changed back to what was checked: nothing to do (a check of other content is dropped when it ends).
    if (row.status !== "IDLE" || row.fingerprint !== fingerprint) {
      await tx.listingCheck.update({ where: { productId }, data: { status: "IDLE", fingerprint, attempts: 0, lockedUntil: null, lastError: null } });
    }
    return;
  }
  if (row && row.fingerprint === fingerprint && row.status !== "IDLE") return; // already waiting (or being checked)
  const data = { status: "QUEUED" as const, fingerprint, queuedAt: now, dueAt: new Date(now.getTime() + CHECK_DELAY_MS), attempts: 0, lockedUntil: null, lastError: null };
  await tx.listingCheck.upsert({ where: { productId }, create: { productId, ...data }, update: data });
}

type Due = { productId: string; fingerprint: string; status: "QUEUED" | "CHECKING" | "IDLE"; attempts: number };
type Outcome = "flagged" | "updated" | "fine" | "changed";

/**
 * Vendora AI's listing checks (milestone 8c). A background job takes queued listings (every minute, a few at a
 * time), sends Claude what shoppers read (and the cover photo, shrunk) and gets back a fixed-format answer: a
 * risk score, one of the report reasons, a note and quotes. A score of 70 or more (or Claude declining to read
 * it) opens an AI flag in Product moderation; the listing stays live, and a person decides with Keep or Remove.
 * The AI never removes, warns or tells the seller anything. Shares the daily AI budget, at most 20 checks per
 * store a day; failures are tried again later (no limit, they cost nothing).
 */
export class ListingCheckService {
  constructor(
    private readonly deps: {
      prisma: PrismaClient;
      /** null = AI off (no key): checks wait in the queue. */
      judge: AiJudge | null;
      limits: AiLimits;
      secret: string;
      logger?: Logger;
      now?: () => Date;
    }
  ) {}

  private now() {
    return this.deps.now?.() ?? new Date();
  }

  /** The job: checks up to 5 due listings; returns how many were checked. */
  async runDue(): Promise<number> {
    const { prisma, judge, limits } = this.deps;
    if (!judge) return 0;
    const now = this.now();
    const due = await prisma.listingCheck.findMany({
      where: { OR: [{ status: "QUEUED", dueAt: { lte: now } }, { status: "CHECKING", lockedUntil: { lt: now } }] },
      orderBy: [{ dueAt: "asc" }, { productId: "asc" }],
      take: CHECKS_PER_RUN,
      select: { productId: true, fingerprint: true, status: true, attempts: true }
    });
    let checked = 0;
    for (const row of due) {
      if (await limits.isResting()) break; // the day's budget is used up: the rest wait (Redis down: this throws, nothing is sent)
      if (await this.checkOne(judge, row, now)) checked++;
    }
    return checked;
  }

  private async checkOne(judge: AiJudge, row: Due, now: Date): Promise<boolean> {
    const { prisma, limits, secret, logger } = this.deps;
    // Claim it, only if it's still as read (another server may run the same job).
    const claimed = await prisma.listingCheck.updateMany({
      where: { productId: row.productId, fingerprint: row.fingerprint, ...(row.status === "CHECKING" ? { status: "CHECKING", lockedUntil: { lt: now } } : { status: "QUEUED", dueAt: { lte: now } }) },
      data: { status: "CHECKING", lockedUntil: new Date(now.getTime() + LOCK_MS), attempts: { increment: 1 } }
    });
    if (claimed.count !== 1) return false;
    const mine = { productId: row.productId, fingerprint: row.fingerprint, status: "CHECKING" as const };
    const attempt = row.attempts + 1;

    const p = await prisma.product.findUnique({ where: { id: row.productId }, select: CONTENT });
    if (!p || p.status !== "ACTIVE") {
      // Hidden, unpublished or removed meanwhile: checked again if it's turned back on.
      await prisma.listingCheck.updateMany({ where: mine, data: { status: "IDLE", attempts: 0, lockedUntil: null } });
      return false;
    }
    if (fingerprintOf(p) !== row.fingerprint) {
      // Changed without being queued (every save queues, so this shouldn't happen): queue what's there now.
      await prisma.listingCheck.updateMany({ where: mine, data: { status: "QUEUED", fingerprint: fingerprintOf(p), queuedAt: now, dueAt: now, attempts: 0, lockedUntil: null } });
      return false;
    }
    if (!(await limits.countCheck(p.storeId))) {
      // This store's checks for today are used up: tomorrow (not counted as a try).
      await prisma.listingCheck.updateMany({ where: mine, data: { status: "QUEUED", lockedUntil: null, attempts: { decrement: 1 }, dueAt: limits.nextDay() } });
      return false;
    }

    const photo = attempt <= PHOTO_TRIES ? photoForCheck(p.images[0]?.url) : null;
    const content: BetaContentBlockParam[] = [];
    if (photo) content.push({ type: "image", source: { type: "url", url: photo } });
    content.push({ type: "text", text: listingText(p, now, Boolean(photo)) });

    let res: AiJudgeResponse;
    try {
      res = await judge.judge({ system: LISTING_CHECK_SYSTEM, content, schema: LISTING_CHECK_SCHEMA, userKey: hmacHex(secret, `ai-store:${p.storeId}`).slice(0, 40) });
    } catch (err) {
      const status = err instanceof AiUnavailableError ? err.status : undefined;
      logger?.warn({ err, productId: row.productId, attempt }, "a listing check failed; it'll be tried again later");
      await this.retry(mine, attempt, now, `Claude didn't answer${status ? ` (HTTP ${status})` : ""}`);
      return false;
    }
    await limits.recordSpend(res.usage.costMicroUsd);

    let result: { riskScore: number | null; reason: CheckReason | null; note: string; quotes: string[]; declined: boolean };
    if (res.stopReason === "refusal") {
      result = { riskScore: null, reason: null, note: DECLINED_NOTE, quotes: [], declined: true };
    } else {
      const v = verdictSchema.safeParse(res.json);
      if (!v.success) {
        logger?.warn({ productId: row.productId, attempt, stopReason: res.stopReason }, "a listing check answer wasn't in the expected form; it'll be tried again later");
        await this.retry(mine, attempt, now, res.stopReason === "max_tokens" ? "The answer was cut short" : "The answer wasn't in the expected form");
        return false;
      }
      const score = v.data.risk_score;
      // A risky score always names a reason.
      const reason = score >= AI_FLAG_THRESHOLD && v.data.reason === "NONE" ? "OTHER" : v.data.reason;
      result = { riskScore: score, reason, note: clip(v.data.note, 590), quotes: realQuotes(v.data.quotes, p), declined: false };
    }

    const outcome = await prisma.$transaction(async (tx): Promise<Outcome> => {
      const done = await tx.listingCheck.updateMany({
        where: mine,
        data: {
          status: "IDLE",
          attempts: 0,
          lockedUntil: null,
          lastError: null,
          checkedFingerprint: row.fingerprint,
          checkedAt: now,
          riskScore: result.riskScore,
          reason: result.reason,
          note: result.note,
          quotes: result.quotes,
          declined: result.declined,
          withPhoto: Boolean(photo),
          model: res.model,
          costMicroUsd: res.usage.costMicroUsd
        }
      });
      if (done.count !== 1) return "changed"; // the seller changed it meanwhile: the new content is checked next
      return this.flag(tx, row.productId, result, res.model, now);
    });
    if (outcome !== "fine") logger?.info({ productId: row.productId, outcome, riskScore: result.riskScore }, "listing check");
    return outcome !== "changed";
  }

  /**
   * Opens an AI flag for a risky result, or updates the listing's open one (at most one, a partial unique index):
   * after an edit, the moderator sees the latest score, even a low one. The AI never closes a flag; a person does.
   */
  private async flag(tx: Tx, productId: string, r: { riskScore: number | null; reason: CheckReason | null; note: string; declined: boolean }, model: string, now: Date): Promise<Outcome> {
    const open = await tx.productFlag.findFirst({ where: { productId, source: "AI", status: "OPEN" }, select: { id: true, reason: true } });
    const risky = r.declined || (r.riskScore ?? 0) >= AI_FLAG_THRESHOLD;
    if (!open && !risky) return "fine";
    const reason = r.declined ? AI_DECLINED : r.reason && r.reason !== "NONE" ? r.reason : open && open.reason !== AI_DECLINED ? open.reason : "OTHER";
    const data = { reason, riskScore: r.riskScore, message: r.note };
    if (open) await tx.productFlag.update({ where: { id: open.id }, data });
    else await tx.productFlag.create({ data: { productId, source: "AI", createdAt: now, ...data } });
    await audit(tx, { actorId: null, action: "product.ai_flag", targetType: "product", targetId: productId, metadata: { riskScore: r.riskScore, reason, declined: r.declined, updated: Boolean(open), model } });
    return open ? "updated" : "flagged";
  }

  private async retry(mine: { productId: string; fingerprint: string; status: "CHECKING" }, attempt: number, now: Date, error: string) {
    const wait = RETRY_MS[Math.min(attempt, RETRY_MS.length) - 1] ?? RETRY_MS[RETRY_MS.length - 1] ?? 0;
    await this.deps.prisma.listingCheck.updateMany({ where: mine, data: { status: "QUEUED", lockedUntil: null, dueAt: new Date(now.getTime() + wait), lastError: error.slice(0, 200) } });
  }
}
