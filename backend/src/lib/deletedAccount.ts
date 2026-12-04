/**
 * A deleted account's row stays (its orders and reviews point to it), but without the person: this name, and an
 * address that can't exist (".invalid" is reserved for exactly that, RFC 2606), so the real one can sign up again.
 */
export const DELETED_USER_NAME = "Deleted user";
const DELETED_DOMAIN = "@deleted.invalid";

export const deletedEmail = (userId: string): string => `deleted-${userId}${DELETED_DOMAIN}`;
export const isDeletedEmail = (email: string): boolean => email.endsWith(DELETED_DOMAIN);
