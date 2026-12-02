/**
 * Checks that the deployed API counts each visitor by their own address (milestone 9a), so rate limits and
 * sign-in lockouts hold per person, not per proxy:
 *
 *   npm run check:visitor-ip -- https://vendora-api-ys96.onrender.com     (the API directly)
 *   npm run check:visitor-ip -- https://vendora-ph-chi.vercel.app             (through the website, F1b)
 *
 * (Node 24 runs this file without a build step too: node scripts/check-visitor-ip.ts <url>.)
 *
 * Directly, the API takes the visitor's address from X-Forwarded-For, TRUST_PROXY_HOPS entries from the right
 * (on Render: Cloudflare, then Render's own proxy, then the app: 3). Too few and everyone shares a proxy's count;
 * too many and a visitor can fake their address. Through the website, Vercel proves itself with a secret header and
 * the API reads the visitor from the Forwarded header Vercel sets (F1b). The rate limiter's RateLimit-Policy header
 * carries a fingerprint of the address it counted (`pk`), so this compares it with the fingerprint of this machine's
 * own address (from Cloudflare's trace page), with and without faked address headers, and with a forged website secret
 * (a wrong one must change nothing). Each request has a random query string, so a cache can't answer for the API.
 * No address is printed. Runs after every deploy of the API and of the website.
 */
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** express-rate-limit's `pk` (draft-8 headers): base64 of the first 12 hex characters of sha256(key); the key is the IPv4 address. */
export const visitorFingerprint = (key: string): string => Buffer.from(createHash("sha256").update(key).digest("hex").slice(0, 12)).toString("base64");

const FAKE = "8.8.4.4";
// Vercel passes a visitor's own X-Forwarded-For on to the API (in place of their address) for some requests and not
// others (measured live 2026-12-02: about half), so one try per case can pass by luck. Each faked case is tried this
// many times, and every try must count this machine.
const TRIES = 8;

async function counted(api: string, headers: Record<string, string> = {}): Promise<string | null> {
  const nocache = Math.random().toString(36).slice(2);
  const res = await fetch(`${api}/api/v1/categories?check=${nocache}`, { headers, signal: AbortSignal.timeout(90_000) });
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
  const faked: (string | null)[] = [];
  // Every address header a visitor could type: X-Forwarded-For (which Vercel often passes on in place of the real
  // address), Forwarded (which the API trusts from Vercel, so it must be overwritten), and two more Vercel passes on.
  const fakes = { "X-Forwarded-For": FAKE, Forwarded: `for=${FAKE}`, "x-vercel-forwarded-for": FAKE, "X-Real-IP": FAKE };
  for (let i = 0; i < TRIES; i++) {
    faked.push(await counted(api, fakes));
    faked.push(await counted(api, { ...fakes, "x-vendora-proxy": `forged-${Math.random().toString(36).slice(2)}` }));
  }
  if (!plain || faked.some((pk) => !pk)) {
    console.error("The API sent no RateLimit-Policy fingerprint: is the rate limiter on, and did express-rate-limit change its headers?");
    return 1;
  }
  if (plain === expected && faked.every((pk) => pk === expected)) {
    console.log(`OK: the API counts this visitor by their own address; a faked X-Forwarded-For or a forged website secret doesn't change it (${faked.length} tries).`);
    return 0;
  }
  const won = faked.filter((pk) => pk === visitorFingerprint(FAKE)).length;
  if (won) console.error(`WRONG: a faked address header decided who is counted in ${won} of ${faked.length} tries: TRUST_PROXY_HOPS is too high, Vercel no longer overwrites Forwarded, or a forged website secret was accepted.`);
  else if (new URL(api).hostname.endsWith(".vercel.app")) console.error("WRONG through the website: the API counts a proxy, not the visitor. Is WEB_PROXY_SECRET the same on Vercel and Render?");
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
