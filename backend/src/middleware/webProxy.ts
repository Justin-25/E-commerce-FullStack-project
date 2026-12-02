import { createHash, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import type { RequestHandler } from "express";

/** The header the website's proxy (Vercel) adds to every /api request it forwards here, with WEB_PROXY_SECRET. */
export const WEB_PROXY_HEADER = "x-vendora-proxy";

const digest = (value: string) => createHash("sha256").update(value).digest();

/**
 * The address in a `Forwarded` header (RFC 7239) with exactly ONE element, e.g. `for=203.0.113.5;proto=https` or
 * `for="[2001:db8::1]:4711"`. Null for anything else (several elements, no `for=`, "unknown", not an address), so an
 * unexpected header is never half-trusted.
 */
export function forwardedFor(header: string | undefined): string | null {
  const elements = header?.split(",") ?? [];
  if (elements.length !== 1) return null;
  const param = elements[0]?.split(";").map((p) => p.trim()).find((p) => p.toLowerCase().startsWith("for="));
  let value = param?.slice(4).trim() ?? "";
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
  const bracketed = /^\[([^\]]+)\](?::\d+)?$/.exec(value); // IPv6, maybe with a port
  if (bracketed?.[1]) value = bracketed[1];
  else if (/^[\d.]+:\d+$/.test(value)) value = value.slice(0, value.lastIndexOf(":")); // IPv4 with a port
  return isIP(value) ? value : null;
}

/**
 * The real visitor behind the website (F1b). The website at vendora-ph-chi.vercel.app forwards /api/* to this API, which
 * adds a hop (Vercel) in front of Render's own (Cloudflare, Render's proxy). Direct calls keep TRUST_PROXY_HOPS (3).
 *
 * - Vercel adds WEB_PROXY_HEADER with a secret only it and the API know (vercel.json, from its env).
 * - On a request with the right secret, the visitor is the address in the `Forwarded` header. Measured live on
 *   2026-12-02 (temporary probe, 140 requests through the website, with faked headers): Vercel sets `Forwarded` itself
 *   every time and overwrites one a visitor types. Not X-Forwarded-For: on many requests Vercel forwards the one the
 *   visitor typed INSTEAD of their address (trusting its first entry, then counting from its right, were both fooled).
 *   Not x-vercel-forwarded-for (also passed through from the visitor) or x-real-ip (not sent at all).
 * - Anything unexpected in `Forwarded`, no secret, or a wrong one: nothing changes, `trust proxy` counts
 *   TRUST_PROXY_HOPS (through the website that's Vercel's address: shared, but never one a visitor chose).
 *
 * The secret header is removed here, before logging, so it never appears in logs or reaches a route.
 * Comparing SHA-256 digests keeps the check constant-time whatever the length of the guess.
 */
export function webProxyVisitor(secret: string | undefined): RequestHandler {
  const expected = secret ? digest(secret) : null;
  return (req, _res, next) => {
    const given = req.headers[WEB_PROXY_HEADER];
    delete req.headers[WEB_PROXY_HEADER];
    if (expected && typeof given === "string" && timingSafeEqual(digest(given), expected)) {
      const visitor = forwardedFor(req.headers.forwarded);
      // `req.ip` is a getter on Express's request prototype; this request gets its own value instead.
      if (visitor) Object.defineProperty(req, "ip", { value: visitor, configurable: true, enumerable: true });
    }
    next();
  };
}
