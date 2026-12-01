import { createHash, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import type { RequestHandler } from "express";

/** The header the website's proxy (Vercel) adds to every /api request it forwards here, with WEB_PROXY_SECRET. */
export const WEB_PROXY_HEADER = "x-vendora-proxy";

const digest = (value: string) => createHash("sha256").update(value).digest();

/**
 * The real visitor behind the website (F1b). The website at vendora-ph-chi.vercel.app forwards /api/* to this API, which
 * adds a hop (Vercel) in front of Render's own two (Cloudflare, Render's proxy). The API is also reachable directly,
 * where TRUST_PROXY_HOPS (3) is right. One hop count can't fit both, so:
 *
 * - Vercel adds WEB_PROXY_HEADER with a secret only it and the API know (vercel.json, from its env).
 * - Vercel starts X-Forwarded-For afresh with the visitor's address (it discards whatever the visitor sent), so on a
 *   request with the right secret the FIRST address in X-Forwarded-For is the visitor.
 * - Without the secret (direct calls, or a wrong guess) nothing changes: `trust proxy` counts TRUST_PROXY_HOPS.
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
      const first = req.headers["x-forwarded-for"]?.toString().split(",")[0]?.trim();
      // `req.ip` is a getter on Express's request prototype; this request gets its own value instead.
      if (first && isIP(first)) Object.defineProperty(req, "ip", { value: first, configurable: true, enumerable: true });
    }
    next();
  };
}
