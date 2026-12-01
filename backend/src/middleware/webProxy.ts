import { createHash, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import type { RequestHandler } from "express";

/** The header the website's proxy (Vercel) adds to every /api request it forwards here, with WEB_PROXY_SECRET. */
export const WEB_PROXY_HEADER = "x-vendora-proxy";

const digest = (value: string) => createHash("sha256").update(value).digest();

/**
 * The real visitor behind the website (F1b). The website at vendora-ph-chi.vercel.app forwards /api/* to this API, which
 * adds one hop (Vercel) in front of Render's own (Cloudflare, Render's proxy). The API is also reachable directly,
 * where TRUST_PROXY_HOPS (3) is right. One hop count can't fit both, so:
 *
 * - Vercel adds WEB_PROXY_HEADER with a secret only it and the API know (vercel.json, from its env).
 * - On a request with the right secret, the visitor is counted TRUST_PROXY_HOPS + 1 entries from the right of
 *   X-Forwarded-For. Every proxy only ever adds entries on the right, so whatever the visitor wrote sits further left
 *   and is never read. (Measured live 2026-12-02: for many requests Vercel keeps the X-Forwarded-For a visitor sends
 *   and adds the real address after it, so the FIRST entry can be anything the visitor likes; trusting it was the F1b-2
 *   mistake. When Vercel drops the visitor's entries instead, the visitor is still at the same place from the right.)
 * - Without the secret (direct calls, or a wrong guess) nothing changes: `trust proxy` counts TRUST_PROXY_HOPS.
 *
 * The secret header is removed here, before logging, so it never appears in logs or reaches a route.
 * Comparing SHA-256 digests keeps the check constant-time whatever the length of the guess.
 */
export function webProxyVisitor(secret: string | undefined, trustProxyHops: number): RequestHandler {
  const expected = secret ? digest(secret) : null;
  return (req, _res, next) => {
    const given = req.headers[WEB_PROXY_HEADER];
    delete req.headers[WEB_PROXY_HEADER];
    if (expected && typeof given === "string" && timingSafeEqual(digest(given), expected)) {
      const chain = req.headers["x-forwarded-for"]?.toString().split(",").map((entry) => entry.trim()) ?? [];
      // Express's `trust proxy` N counts the visitor N entries from the right; Vercel is one hop more.
      const visitor = chain[chain.length - (trustProxyHops + 1)];
      // `req.ip` is a getter on Express's request prototype; this request gets its own value instead.
      if (visitor && isIP(visitor)) Object.defineProperty(req, "ip", { value: visitor, configurable: true, enumerable: true });
    }
    next();
  };
}
