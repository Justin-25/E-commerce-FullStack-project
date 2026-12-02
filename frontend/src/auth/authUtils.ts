// Small, pure helpers for the sign-in pages (F2a). Unit-tested in authUtils.test.ts.

/** Pages that are part of signing in: never a place to "go back to" afterwards (it would loop). */
const AUTH_PAGES = ["/sign-in", "/sign-up", "/verify-email", "/two-step", "/forgot-password", "/reset-password"];

/**
 * Where to go after signing in, from `?next=`. Only a path on this site: "/orders?tab=1" is fine, but "//evil.example",
 * "https://evil.example" or "/\evil.example" would make Vendora's own sign-in page send people to another website
 * (an "open redirect", a favourite of phishing emails). Anything else gives the fallback.
 */
export function safeNext(raw: string | null | undefined, fallback = "/"): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) return fallback;
  try {
    const base = "https://vendora.invalid";
    const url = new URL(raw, base);
    if (url.origin !== base) return fallback;
    if (AUTH_PAGES.includes(url.pathname)) return fallback;
    return url.pathname + url.search + url.hash;
  } catch {
    return fallback;
  }
}

// "Continue with Google" leaves the site; the API brings people back to "/". The page they wanted is kept in this tab
// meanwhile (sessionStorage: this tab only, gone when it closes) and resumed on return, if that's within 10 minutes
// (someone who backs out of Google and signs in much later isn't sent somewhere unexpected). Storage can be blocked.
const NEXT_KEY = "vd_next";
const NEXT_MAX_AGE_MS = 10 * 60_000;
export function rememberNext(next: string, now = Date.now()): void {
  try {
    if (next !== "/") sessionStorage.setItem(NEXT_KEY, JSON.stringify({ next, at: now }));
    else sessionStorage.removeItem(NEXT_KEY);
  } catch {
    // private mode or blocked storage: people just land on the home page
  }
}
export function takeRememberedNext(now = Date.now()): string | null {
  try {
    const raw = sessionStorage.getItem(NEXT_KEY);
    sessionStorage.removeItem(NEXT_KEY);
    const saved = raw ? (JSON.parse(raw) as { next?: unknown; at?: unknown }) : null;
    if (!saved || typeof saved.next !== "string" || typeof saved.at !== "number" || now - saved.at > NEXT_MAX_AGE_MS) return null;
    return safeNext(saved.next, "/");
  } catch {
    return null;
  }
}

// The address being verified ("Check your email"), so a reload of that page still knows it. This tab only.
const VERIFY_KEY = "vd_verify_email";
export function rememberVerifyEmail(email: string): void {
  try {
    sessionStorage.setItem(VERIFY_KEY, email);
  } catch {
    // the page then asks for the address
  }
}
export function readVerifyEmail(): string | null {
  try {
    return sessionStorage.getItem(VERIFY_KEY);
  } catch {
    return null;
  }
}

/** Keeps `next` on links between the sign-in pages (sign in ⇄ create account ⇄ forgot password). */
export const withNext = (path: string, next: string) => (next !== "/" ? `${path}?next=${encodeURIComponent(next)}` : path);

export type Strength = "weak" | "fair" | "good" | "strong";

// The start of passwords that top every leaked-password list. The API's real check (Have I Been Pwned) runs on submit.
const COMMON = /^(password|passw0rd|p@ssw0rd|qwerty|letmein|welcome|iloveyou|admin|abc123|123456|111111|monkey|dragon|sunshine|vendora)/i;

/**
 * A small estimate for the strength meter (Figma "PasswordStrength"), not a security rule: the API decides what's
 * accepted (8+ characters, not a known leaked password). Length counts most, then variety (lower, upper, digits,
 * symbols, spaces); a common start, one repeated character or only digits is weak whatever the length.
 */
export function passwordStrength(password: string): Strength | null {
  if (!password) return null;
  if (password.length < 8 || COMMON.test(password) || /^(.)\1+$/.test(password) || /^\d+$/.test(password)) return "weak";
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9\s]/, /\s/].filter((re) => re.test(password)).length;
  const score = (password.length >= 16 ? 3 : password.length >= 12 ? 2 : 1) + (kinds >= 3 ? 1 : 0);
  return score <= 1 ? "fair" : score === 2 ? "good" : "strong";
}

/** "maria.santos@gmail.com" → "maria.s•••@gmail.com" (Figma, "Check your email"): enough to recognise, not to copy. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at < 1) return email;
  const local = email.slice(0, at);
  // About 60%, at most 7 characters, and never the whole name ("jo" → "j•••").
  const keep = Math.max(1, Math.min(7, local.length - 1, Math.ceil(local.length * 0.6)));
  return `${local.slice(0, keep)}•••${email.slice(at)}`;
}

/** 899 → "14:59", 42 → "0:42" (the lockout and "Resend in …" timers). */
export function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
