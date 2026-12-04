import type { Prisma } from "../../generated/prisma/client.js";
import { notSignedIn } from "./authErrors.js";

/**
 * Locks this account's row until the transaction ends, so its changes run one at a time: two tabs, or a tab and
 * "Delete account". A request that was waiting while the account got deleted stops here (401), instead of adding
 * an order, an address or a store to an account that no longer exists.
 */
export async function lockUser(tx: Prisma.TransactionClient, userId: string): Promise<void> {
  const [user] = await tx.$queryRaw<{ deletedAt: Date | null }[]>`SELECT "deletedAt" FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
  if (!user || user.deletedAt) throw notSignedIn();
}
