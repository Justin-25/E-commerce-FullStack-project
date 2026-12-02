import { createHash } from "node:crypto";
import type { RequestHandler } from "express";

/**
 * TEMPORARY (F1b-2, 2026-12-02), removed with the fix it measures for.
 *
 * Through the website, Vercel sometimes forwards the X-Forwarded-For a visitor typed instead of their real address, so
 * that header can't identify the visitor. This measures which address headers Vercel sets itself: every response gets
 * `x-vendora-forwarding-probe` with the NAMES of the request's headers and, for each address header, a fingerprint of
 * each value in order. It's the same short fingerprint the rate limiter already sends in RateLimit-Policy, so no address
 * (and no header value such as the website secret) is ever shown; whoever sends the request can compare the
 * fingerprints with those of their own address and of addresses they faked.
 */
export const PROBE_HEADER = "x-vendora-forwarding-probe";
const ADDRESS_HEADERS = ["x-forwarded-for", "x-real-ip", "x-vercel-forwarded-for", "cf-connecting-ip", "true-client-ip", "x-client-ip", "forwarded"];

const fingerprint = (value: string) => Buffer.from(createHash("sha256").update(value).digest("hex").slice(0, 12)).toString("base64");

export const forwardingProbe: RequestHandler = (req, res, next) => {
  const report: Record<string, string[]> = { names: Object.keys(req.headers).sort() };
  for (const name of ADDRESS_HEADERS) {
    const raw = req.headers[name];
    if (raw === undefined) continue;
    const values = (Array.isArray(raw) ? raw.join(",") : raw).split(",").map((value) => value.trim());
    // Forwarded (RFC 7239): `for=192.0.2.43;proto=https, for="[2001:db8::1]"`: fingerprint each for= address.
    report[name] = (name === "forwarded" ? values.map((v) => /for="?\[?([^";\]]+)/i.exec(v)?.[1] ?? "") : values).map(fingerprint);
  }
  res.setHeader(PROBE_HEADER, JSON.stringify(report));
  next();
};
