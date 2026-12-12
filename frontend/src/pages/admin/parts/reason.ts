/** The API's limits for a reason or an identity check (backend admin.schemas.ts). */
export const REASON_MIN = 10;
export const REASON_MAX = 500;

/** What's wrong with the words, as the API would say it; undefined when they're fine. */
export function checkReason(text: string, tooShort: string): string | undefined {
  const t = text.trim();
  if (t.length < REASON_MIN) return tooShort;
  return t.length > REASON_MAX ? "Use 500 characters or fewer" : undefined;
}
