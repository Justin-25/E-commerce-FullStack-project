const KEY = "vd:account-deleted";

/**
 * The account was just deleted. Called right before the full page load to Home: memory doesn't survive it, so the masked
 * address waits in sessionStorage (this tab only) and is removed as soon as Home reads it (AccountDeletedNotice).
 */
export function rememberAccountDeleted(maskedEmail: string): void {
  try {
    sessionStorage.setItem(KEY, maskedEmail);
  } catch {
    // Storage blocked (a private window): the account is deleted all the same; only the message is skipped.
  }
}

/** The masked address, if the account was just deleted in this tab. Reading doesn't remove it (React may read twice). */
export function readAccountDeleted(): string | null {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/** Shown once: a reload or Back doesn't show the message again. */
export function forgetAccountDeleted(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // nothing was stored
  }
}
