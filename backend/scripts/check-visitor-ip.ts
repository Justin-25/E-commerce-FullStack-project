/**
 * Checks that the deployed API counts each visitor by their own address (milestone 9a), so rate limits and
 * sign-in lockouts hold per person, not per proxy:
 *
 *   npm run check:visitor-ip -- https://vendora-api-ys96.onrender.com
 *
 * Behind proxies the API takes the visitor's address from X-Forwarded-For, TRUST_PROXY_HOPS entries from the right
 * (on Render: Cloudflare, then Render's own proxy, then the app: 3). Too few and everyone shares a proxy's count;
 * too many and a visitor can fake their address. The rate limiter's RateLimit-Policy header carries a fingerprint
 * of the address it counted (`pk`), so this compares it with the fingerprint of this machine's own address (from
 * Cloudflare's trace page), with and without a fake X-Forwarded-For. No address is printed. Runs after every deploy.
 */
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** express-rate-limit's `pk` (draft-8 headers): base64 of the first 12 hex characters of sha256(key); the key is the IPv4 address. */
export const visitorFingerprint = (key: string): string => Buffer.from(createHash("sha256").update(key).digest("hex").slice(0, 12)).toString("base64");

const FAKE = "203.0.113.77";

async function counted(api: string, headers: Record<string, string> = {}): Promise<string | null> {
  const res = await fetch(`${api}/api/v1/categories`, { headers, signal: AbortSignal.timeout(90_000) });
  return /pk=:([^:]+):/.exec(res.headers.get("ratelimit-policy") ?? "")?.[1] ?? null;
}

async function main(api: string): Promise<number> {
  const trace = await (await fetch("https://www.cloudflare.com/cdn-cgi/trace", { signal: AbortSignal.timeout(15_000) })).text();
  const mine = /^ip=(.+)$/m.exec(trace)?.[1]?.trim();
  if (!mine || mine.includes(":")) {
    console.log("Skipped: this machine has no IPv4 address to compare with (the check needs one).");
    return 0;
  }
  const expected = visitorFingerprint(mine);
  const plain = await counted(api);
  const faked = await counted(api, { "X-Forwarded-For": FAKE });
  if (!plain || !faked) {
    console.error("The API sent no RateLimit-Policy fingerprint: is the rate limiter on, and did express-rate-limit change its headers?");
    return 1;
  }
  if (plain === expected && faked === expected) {
    console.log("OK: the API counts this visitor by their own address, and a faked X-Forwarded-For doesn't change it.");
    return 0;
  }
  if (faked === visitorFingerprint(FAKE)) console.error("WRONG: a faked X-Forwarded-For decides who is counted: TRUST_PROXY_HOPS is too high.");
  else console.error("WRONG: the API counts a proxy's address, not the visitor's: TRUST_PROXY_HOPS is too low (or the proxies changed).");
  return 1;
}

// Run directly (npm run check:visitor-ip), not when a test imports visitorFingerprint.
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const api = process.argv[2]?.replace(/\/+$/, "");
  if (!api || !/^https:\/\/[a-z0-9.-]+$/i.test(api)) {
    console.error("Give the API's https address, e.g. npm run check:visitor-ip -- https://vendora-api-ys96.onrender.com");
    process.exit(1);
  }
  process.exit(await main(api));
}
