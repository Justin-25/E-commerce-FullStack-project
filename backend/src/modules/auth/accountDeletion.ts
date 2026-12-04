import type { Config } from "../../config/env.js";
import type { Prisma, PrismaClient } from "../../generated/prisma/client.js";
import { BackgroundMailer } from "../../lib/backgroundMailer.js";
import { DELETED_USER_NAME, deletedEmail } from "../../lib/deletedAccount.js";
import type { EmailSender } from "../../lib/email.js";
import { AppError } from "../../lib/errors.js";
import type { KeyValueStore } from "../../lib/kv.js";
import type { Logger } from "../../lib/logger.js";
import type { MediaAccess, MediaStorage } from "../../lib/media.js";
import { audit } from "../admin/audit.js";
import { accountDeletedMessage } from "./auth.emails.js";
import { notSignedIn } from "./authErrors.js";
import { authKeys } from "./keys.js";
import { lockUser } from "./lockUser.js";
import type { SecurityService } from "./security.service.js";
import { bestEffort } from "./sessionRevoker.js";
import { ACCESS_TTL_SECONDS, type AccessClaims } from "./tokens.js";

type Db = PrismaClient | Prisma.TransactionClient;

/** Why an account can't be deleted right now (the page explains each one). */
export type DeletionBlock =
  | { reason: "admin_account" | "has_store" }
  /** Up to 5 of the orders in the way, newest first, and how many there are. */
  | { reason: "open_orders" | "unfinished_refunds"; total: number; orders: { id: string; number: string }[] };

const MESSAGE: Record<DeletionBlock["reason"], string> = {
  admin_account: "Admin accounts can't be deleted here.",
  has_store: "This account has a store. Contact Vendora support to close it first.",
  open_orders: "You have orders that aren't finished yet. You can delete your account once they are.",
  unfinished_refunds: "A refund to you isn't finished yet. You can delete your account once it is."
};
const SHOWN_ORDERS = 5;

/**
 * "Delete account": the person is erased, the business records stay.
 *
 * Orders, payments, refunds and reviews point to the account and must remain (accounting, sellers' books, honest
 * ratings), so the row isn't removed: it's emptied. Everything personal goes, also the copies: each order's saved
 * name, phone and street (the city and region stay: sales reports and the delivery fee), and the PayMongo messages
 * never hold any (see withoutPersonalDetails). It's one transaction: all of it happens, or none.
 *
 * Refused while money or a package is on its way (we'd have nobody to send it to), for stores (a seller's buyers and
 * payouts; only a draft that was never submitted goes with the account) and for admins.
 */
export class AccountDeletionService {
  private readonly mailer: BackgroundMailer;

  constructor(
    private readonly deps: {
      prisma: PrismaClient;
      kv: KeyValueStore;
      /** null = uploads off: then there are no files to delete either. */
      media: MediaStorage | null;
      security: Pick<SecurityService, "requireConfirmed">;
      email: EmailSender;
      config: Pick<Config, "APP_URL">;
      logger?: Logger;
      now?: () => Date;
    }
  ) {
    this.mailer = new BackgroundMailer(deps.email, deps.logger);
  }

  async drain(): Promise<void> {
    await this.mailer.drain();
  }

  /** What the page shows before asking: what's in the way, and what deleting would take with it. */
  async preview(userId: string) {
    const { prisma } = this.deps;
    const [blocks, reviews, draft] = await Promise.all([
      this.blocks(prisma, userId),
      prisma.review.count({ where: { userId } }),
      prisma.store.findFirst({ where: { ownerId: userId, status: "DRAFT" }, select: { name: true } })
    ]);
    return { canDelete: blocks.length === 0, blocks, reviews, draftStore: draft?.name ?? null };
  }

  /** Needs "Confirm it's you". Can't be undone. */
  async delete(claims: AccessClaims): Promise<void> {
    const { prisma, kv, security, config, logger } = this.deps;
    const { userId } = claims;
    await security.requireConfirmed(claims);
    const now = this.deps.now?.() ?? new Date();

    const { was, files } = await prisma.$transaction(
      async (tx) => {
        // Placing an order, saving an address and setting up a store lock this row too: none can slip in below.
        await lockUser(tx, userId);
        const was = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true, name: true, status: true } });
        if (was.status !== "ACTIVE") throw notSignedIn();
        const [block] = await this.blocks(tx, userId);
        if (block) throw new AppError(409, "CONFLICT", MESSAGE[block.reason], { details: { reason: block.reason } });

        const files = await this.deleteDraftStore(tx, userId);
        await this.eraseActivity(tx, userId);
        await this.cleanOrders(tx, userId, now);
        await tx.user.update({
          where: { id: userId },
          data: {
            name: DELETED_USER_NAME,
            email: deletedEmail(userId),
            emailVerifiedAt: null,
            phone: null,
            passwordHash: null,
            passwordChangedAt: null,
            twoFactorSecret: null,
            twoFactorEnabledAt: null,
            lastLoginAt: null,
            suspendedAt: null, // an earlier suspension's reason can describe the person
            suspendedReason: null,
            suspendedById: null,
            priceDropEmails: false,
            priceDropEmailedAt: null,
            deletedAt: now
          }
        });
        // Support can see THAT it happened, not who it was (no IP, no name).
        await audit(tx, { actorId: userId, action: "user.delete", targetType: "user", targetId: userId });
        return { was, files };
      },
      { timeout: 30_000, maxWait: 10_000 }
    );

    // The sign-ins are gone from the database; this stops every access pass of the account at once (a refresh that was
    // running meanwhile could still hand one out, so also the ones made until the last could have expired).
    await bestEffort(logger, "deleted account: its access passes stay valid up to 15 minutes", () =>
      kv.set(authKeys.invalidBefore(userId), String(Math.floor(now.getTime() / 1000) + ACCESS_TTL_SECONDS), 2 * ACCESS_TTL_SECONDS)
    );
    await Promise.all(files.map((f) => this.removeFile(f)));
    this.mailer.send(accountDeletedMessage(was.email, was.name, config.APP_URL));
  }

  private async blocks(db: Db, userId: string): Promise<DeletionBlock[]> {
    const openOrder: Prisma.OrderWhereInput = {
      userId,
      OR: [{ status: "PENDING_PAYMENT" }, { sellerOrders: { some: { status: { in: ["AWAITING_PAYMENT", "PREPARING", "SHIPPED", "RETURN_REQUESTED"] } } } }]
    };
    const refunding: Prisma.OrderWhereInput = { userId, payments: { some: { refunds: { some: { status: { in: ["PENDING", "FAILED"] } } } } } };
    const user = await db.user.findUnique({ where: { id: userId }, select: { role: true, deletedAt: true, store: { select: { status: true, submittedAt: true } } } });
    if (!user || user.deletedAt) throw notSignedIn();

    const found: DeletionBlock[] = [];
    if (user.role === "ADMIN") found.push({ reason: "admin_account" });
    if (user.store && (user.store.status !== "DRAFT" || user.store.submittedAt)) found.push({ reason: "has_store" });
    for (const [reason, where] of [["open_orders", openOrder], ["unfinished_refunds", refunding]] as const) {
      const total = await db.order.count({ where });
      if (total === 0) continue;
      const orders = await db.order.findMany({ where, orderBy: { orderNumber: "desc" }, take: SHOWN_ORDERS, select: { id: true, orderNumber: true } });
      found.push({ reason, total, orders: orders.map((o) => ({ id: o.id, number: `VD-${o.orderNumber}` })) });
    }
    return found;
  }

  /** A never-submitted store set-up: its details, documents and payout account. Returns its uploaded files, to delete after the transaction. */
  private async deleteDraftStore(tx: Prisma.TransactionClient, userId: string): Promise<{ publicId: string; access: MediaAccess }[]> {
    const store = await tx.store.findUnique({ where: { ownerId: userId }, select: { id: true, logoPublicId: true, documents: { select: { fileKey: true } } } });
    if (!store) return [];
    await tx.store.delete({ where: { id: store.id } }); // its documents and payout account go with it (ON DELETE CASCADE)
    return [...store.documents.map((d) => ({ publicId: d.fileKey, access: "private" as const })), ...(store.logoPublicId ? [{ publicId: store.logoPublicId, access: "public" as const }] : [])];
  }

  /** Everything that belongs to the person alone. The database only does this by itself when the user row is deleted, and ours stays. */
  private async eraseActivity(tx: Prisma.TransactionClient, userId: string) {
    // Follower counts are stored on the stores (locked in id order, so two deletions can't deadlock).
    await tx.$executeRaw`
      UPDATE stores SET "followerCount" = greatest("followerCount" - 1, 0)
      WHERE id IN (SELECT s.id FROM stores s JOIN store_follows f ON f."storeId" = s.id WHERE f."userId" = ${userId}::uuid ORDER BY s.id FOR UPDATE OF s)`;
    const mine = { where: { userId } };
    await tx.storeFollow.deleteMany(mine);
    await tx.wishlistItem.deleteMany(mine);
    await tx.cart.deleteMany(mine);
    await tx.address.deleteMany(mine);
    await tx.aiConversation.deleteMany(mine);
    await tx.oAuthAccount.deleteMany(mine);
    await tx.authToken.deleteMany(mine);
    await tx.twoFactorReset.deleteMany(mine);
    await tx.backupCode.deleteMany(mine);
    await tx.trustedDevice.deleteMany(mine);
    await tx.securityEvent.deleteMany(mine);
    await tx.session.deleteMany(mine);
  }

  /** The copies in the orders. What stays is listed, not what goes: a field added to the address later is erased too. */
  private async cleanOrders(tx: Prisma.TransactionClient, userId: string, now: Date) {
    await tx.$executeRaw`
      UPDATE orders SET "updatedAt" = ${now}, "shippingAddress" = jsonb_build_object(
        'fullName', ${DELETED_USER_NAME}::text,
        'city', "shippingAddress"->'city',
        'province', "shippingAddress"->'province',
        'region', "shippingAddress"->'region')
      WHERE "userId" = ${userId}::uuid`;
    await tx.payment.updateMany({ where: { order: { userId }, checkoutUrl: { not: null } }, data: { checkoutUrl: null } }); // PayMongo's page shows who paid
  }

  /** After the transaction, so a failed deletion never loses a file. A file left behind is private and unreferenced, and logged for a person. */
  private async removeFile({ publicId, access }: { publicId: string; access: MediaAccess }) {
    await this.deps.media?.remove(publicId, access).catch((err: unknown) => this.deps.logger?.error({ err, publicId }, "deleted account: couldn't delete an uploaded file; delete it in Cloudinary"));
  }
}
