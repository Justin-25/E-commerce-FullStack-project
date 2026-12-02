import { Router } from "express";
import { pino } from "pino";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { visitorFingerprint } from "../scripts/check-visitor-ip.js";
import { redactUrl } from "../src/middleware/requestLogger.js";
import { buildApp } from "./helpers.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe("GET /health (liveness)", () => {
  it("returns ok with security headers and a request id", async () => {
    const res = await request(buildApp()).get("/health");
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
    expect(typeof res.body.uptimeSeconds).toBe("number");
    expect(res.body.version).toBeNull(); // not deployed: no commit
    // Deployed: the commit Render runs, so the deploy job can see the new code is live.
    expect((await request(buildApp({ env: { RENDER_GIT_COMMIT: "ed6a9370c0ffee" } })).get("/health")).body.version).toBe("ed6a937");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["strict-transport-security"]).toContain("max-age=");
    expect(res.headers["x-powered-by"]).toBeUndefined();
    expect(res.headers["x-request-id"]).toMatch(UUID);
  });

  it("reuses a safe X-Request-Id and replaces an unsafe one", async () => {
    const app = buildApp();
    const safe = await request(app).get("/health").set("X-Request-Id", "checkout-test_42");
    expect(safe.headers["x-request-id"]).toBe("checkout-test_42");
    const unsafe = await request(app).get("/health").set("X-Request-Id", "<script>alert(1)</script>");
    expect(unsafe.headers["x-request-id"]).toMatch(UUID);
  });

  it("is not rate limited", async () => {
    const app = buildApp({ env: { RATE_LIMIT_MAX: "1" } });
    for (let i = 0; i < 3; i++) expect((await request(app).get("/health")).status).toBe(200);
  });
});

describe("GET /ready (readiness)", () => {
  it("is ready when every configured dependency answers", async () => {
    const res = await request(buildApp({ checks: { redis: async () => "PONG", database: null } })).get("/ready");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ready", checks: { redis: "ok", database: "not_configured" } });
  });

  it("returns 503 without leaking why the dependency failed", async () => {
    const failing = async () => { throw new Error("NOAUTH secret-token-123"); };
    const res = await request(buildApp({ checks: { redis: failing } })).get("/ready");
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: "not_ready", checks: { redis: "error" } });
    expect(JSON.stringify(res.body)).not.toContain("secret-token");
  });

  it("treats a dependency that hangs as down", async () => {
    const hangs = () => new Promise(() => undefined);
    const res = await request(buildApp({ checks: { redis: hangs }, readinessTimeoutMs: 50 })).get("/ready");
    expect(res.status).toBe(503);
    expect(res.body.checks.redis).toBe("error");
  });
});

describe("error responses", () => {
  it("returns the standard 404 shape for unknown routes", async () => {
    const res = await request(buildApp()).get("/nope");
    expect(res.status).toBe(404);
    expect(res.body.error).toMatchObject({ code: "NOT_FOUND", message: "Route not found" });
    expect(res.body.error.requestId).toBe(res.headers["x-request-id"]);
  });

  it("rejects malformed JSON with 400 INVALID_JSON", async () => {
    const res = await request(buildApp()).post("/api/v1/echo").set("Content-Type", "application/json").send('{"email": ');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("INVALID_JSON");
  });

  it("rejects bodies over the 10 KB limit with 413", async () => {
    const res = await request(buildApp()).post("/api/v1/echo").send({ note: "x".repeat(11 * 1024) });
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe("PAYLOAD_TOO_LARGE");
  });

  it("accepts a normal JSON body (with a CSRF token)", async () => {
    const agent = request.agent(buildApp());
    const { body } = await agent.get("/api/v1/auth/csrf");
    const res = await agent.post("/api/v1/echo").set("X-CSRF-Token", body.csrfToken).send({ email: "maria@example.com" });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ body: { email: "maria@example.com" } });
  });

  it("refuses a POST without a CSRF token (403 CSRF_INVALID)", async () => {
    const res = await request(buildApp()).post("/api/v1/echo").send({ email: "maria@example.com" });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("CSRF_INVALID");
  });

  it("hides internal error details (no message, no stack)", async () => {
    const res = await request(buildApp()).get("/api/v1/boom");
    expect(res.status).toBe(500);
    expect(res.body.error).toMatchObject({ code: "INTERNAL_ERROR", message: "Something went wrong. Please try again." });
    expect(res.text).not.toContain("hunter2");
    expect(res.text).not.toContain("at ");
  });

  it("passes safe AppError messages through", async () => {
    const res = await request(buildApp()).get("/api/v1/forbidden");
    expect(res.status).toBe(403);
    expect(res.body.error).toMatchObject({ code: "FORBIDDEN", message: "You can't do that" });
  });
});

describe("CORS", () => {
  it("allows the configured frontend origin with cookies", async () => {
    const res = await request(buildApp()).get("/health").set("Origin", "http://localhost:5173");
    expect(res.headers["access-control-allow-origin"]).toBe("http://localhost:5173");
    expect(res.headers["access-control-allow-credentials"]).toBe("true");
  });

  it("gives no CORS permission to other origins", async () => {
    const res = await request(buildApp()).get("/health").set("Origin", "https://evil.example");
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("answers preflight requests from the frontend", async () => {
    const res = await request(buildApp())
      .options("/api/v1/echo")
      .set("Origin", "http://localhost:5173")
      .set("Access-Control-Request-Method", "POST");
    expect(res.status).toBe(204);
    expect(res.headers["access-control-allow-methods"]).toContain("POST");
  });
});

describe("rate limiting", () => {
  it("returns 429 RATE_LIMITED after the limit, with RateLimit headers", async () => {
    const app = buildApp({ env: { RATE_LIMIT_MAX: "2" }, checks: {} });
    expect((await request(app).get("/ready")).status).toBe(200);
    expect((await request(app).get("/ready")).status).toBe(200);
    const res = await request(app).get("/ready");
    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe("RATE_LIMITED");
    expect(res.headers["ratelimit-policy"]).toBeDefined();
  });

  it("counts the address TRUST_PROXY_HOPS points at, and its fingerprint is what the deploy check compares (9a)", async () => {
    // On Render, measured live: X-Forwarded-For arrives as "visitor, Cloudflare's edge, Render's internal proxy"
    // (10.x) and Express counts 3 entries from the right.
    const app = buildApp({ env: { TRUST_PROXY_HOPS: "3" }, checks: {} });
    const pkOf = async (xff: string) => /pk=:([^:]+):/.exec((await request(app).get("/ready").set("X-Forwarded-For", xff)).headers["ratelimit-policy"] ?? "")?.[1];
    expect(await pkOf("203.0.113.5, 172.68.1.1, 10.20.30.40")).toBe(visitorFingerprint("203.0.113.5"));
    // A visitor's own fake entry sits further left (Cloudflare adds the real address after it) and is never counted.
    expect(await pkOf("198.51.100.9, 203.0.113.5, 172.68.1.1, 10.20.30.40")).toBe(visitorFingerprint("203.0.113.5"));
    // One hop too few counts a proxy, the mistake the live check caught.
    const tooFew = buildApp({ env: { TRUST_PROXY_HOPS: "2" }, checks: {} });
    expect(/pk=:([^:]+):/.exec((await request(tooFew).get("/ready").set("X-Forwarded-For", "203.0.113.5, 172.68.1.1, 10.20.30.40")).headers["ratelimit-policy"] ?? "")?.[1]).toBe(visitorFingerprint("172.68.1.1"));
  });
});

describe("visitors who come through the website (F1b, Vercel in front)", () => {
  // Through Vercel, measured live in F1b: X-Forwarded-For = "visitor, Vercel's egress, Cloudflare's edge" + Render's
  // own 10.x, one hop more than direct calls. For many requests Vercel KEEPS whatever X-Forwarded-For the visitor sent
  // and adds the real address after it (measured live 2026-12-02), so only counting from the right is safe.
  const SECRET = "Q2hhbmdlLW1lLXRoaXMtaXMtYS10ZXN0LXNlY3JldC0zMmJ5dGVz";
  const VIA_VERCEL = "198.51.100.7, 76.76.21.9, 172.68.1.1, 10.20.30.40";
  const echo = Router().get("/echo", (req, res) => {
    res.json({ ip: req.ip, header: req.headers["x-vendora-proxy"] ?? null });
  });
  const app = (env: Record<string, string> = {}) => buildApp({ env: { TRUST_PROXY_HOPS: "3", WEB_PROXY_SECRET: SECRET, ...env }, routers: [echo], checks: {} });
  const pk = (res: request.Response) => /pk=:([^:]+):/.exec(res.headers["ratelimit-policy"] ?? "")?.[1];

  it("with the website's secret, counts the visitor Vercel reports, and routes never see the secret", async () => {
    const res = await request(app()).get("/api/v1/echo").set("X-Forwarded-For", VIA_VERCEL).set("x-vendora-proxy", SECRET);
    expect(res.body).toEqual({ ip: "198.51.100.7", header: null });
    expect(pk(res)).toBe(visitorFingerprint("198.51.100.7")); // the rate limit counts the visitor too
  });

  it("with the secret, addresses the visitor wrote themselves are never counted (they sit to the left)", async () => {
    // What the live check caught: a visitor sends "X-Forwarded-For: 8.8.4.4" and Vercel adds the real address after it.
    for (const written of ["8.8.4.4", "8.8.4.4, 1.1.1.1", "not-an-ip", "8.8.4.4, not-an-ip", "::1"]) {
      const res = await request(app()).get("/api/v1/echo").set("X-Forwarded-For", `${written}, ${VIA_VERCEL}`).set("x-vendora-proxy", SECRET);
      expect(res.body.ip, written).toBe("198.51.100.7");
      expect(pk(res), written).toBe(visitorFingerprint("198.51.100.7"));
    }
  });

  it("without the secret, or with a wrong one, falls back to the hop count (nobody can pick their own address)", async () => {
    for (const secret of [undefined, "wrong", SECRET.slice(0, -1), SECRET.toLowerCase()]) {
      const req = request(app()).get("/api/v1/echo").set("X-Forwarded-For", VIA_VERCEL);
      const res = await (secret === undefined ? req : req.set("x-vendora-proxy", secret));
      expect(res.body, String(secret)).toEqual({ ip: "76.76.21.9", header: null }); // 3 hops from the right
    }
  });

  it("ignores the header when no secret is configured; a chain too short, or no address where the visitor should be, falls back to the hops", async () => {
    const off = buildApp({ env: { TRUST_PROXY_HOPS: "3" }, routers: [echo], checks: {} });
    expect((await request(off).get("/api/v1/echo").set("X-Forwarded-For", VIA_VERCEL).set("x-vendora-proxy", SECRET)).body.ip).toBe("76.76.21.9");
    // Not an address where the visitor should be: the hop count decides, as for a direct call (a proxy, never a fake).
    const junk = await request(app()).get("/api/v1/echo").set("X-Forwarded-For", "not-an-ip, 76.76.21.9, 172.68.1.1, 10.20.30.40").set("x-vendora-proxy", SECRET);
    expect(junk.body.ip).toBe("76.76.21.9");
    // Fewer entries than hops + 1 (not what Vercel sends): nothing is read from the left end either.
    const short = await request(app()).get("/api/v1/echo").set("X-Forwarded-For", "76.76.21.9, 172.68.1.1, 10.20.30.40").set("x-vendora-proxy", SECRET);
    expect(short.body.ip).toBe("76.76.21.9");
  });

  it("TEMPORARY probe: shows header names and fingerprints of address headers, never a value", async () => {
    const res = await request(app())
      .get("/api/v1/echo")
      .set("X-Forwarded-For", "8.8.4.4, 198.51.100.7")
      .set("X-Real-IP", "198.51.100.7")
      .set("Forwarded", 'for=192.0.2.43;proto=https, for="[2001:db8::1]:4711"')
      .set("x-vendora-proxy", SECRET);
    const raw = res.headers["x-vendora-forwarding-probe"] as string;
    expect(raw).not.toContain(SECRET);
    expect(raw).not.toContain("198.51.100.7");
    const probe = JSON.parse(raw) as Record<string, string[]>;
    expect(probe.names).toContain("x-vendora-proxy");
    expect(probe["x-forwarded-for"]).toEqual([visitorFingerprint("8.8.4.4"), visitorFingerprint("198.51.100.7")]);
    expect(probe["x-real-ip"]).toEqual([visitorFingerprint("198.51.100.7")]);
    expect(probe.forwarded).toEqual([visitorFingerprint("192.0.2.43"), visitorFingerprint("2001:db8::1")]);
    expect(probe["x-vercel-forwarded-for"]).toBeUndefined();
  });

  it("refuses a WEB_PROXY_SECRET that is too short", () => {
    expect(() => app({ WEB_PROXY_SECRET: "short" })).toThrow(/WEB_PROXY_SECRET/);
  });
});

describe("request logs", () => {
  it("never contain one-time codes from the URL (e.g. Google's sign-in code)", async () => {
    const lines: string[] = [];
    const logger = pino({ level: "info" }, { write: (line: string) => void lines.push(line) });
    await request(buildApp({ logger })).get("/api/v1/query?code=4/0AbCdEfSECRET&state=STATE-SECRET&scope=openid&page=2");
    const logged = lines.join("\n");
    expect(logged).not.toContain("SECRET");
    expect(logged).toContain("/api/v1/query?code=%5Bredacted%5D&state=%5Bredacted%5D&scope=openid&page=2");
  });

  it("leave ordinary URLs untouched", () => {
    expect(redactUrl("/api/v1/products?page=2&sort=price")).toBe("/api/v1/products?page=2&sort=price");
    expect(redactUrl("/health")).toBe("/health");
    expect(redactUrl("/x?Token=abc")).toBe("/x?Token=%5Bredacted%5D");
  });
});

describe("query string parsing", () => {
  it("keeps the last value of repeated keys and never builds nested objects", async () => {
    const res = await request(buildApp()).get("/api/v1/query?sort=price&sort=name&price[$gt]=0&__proto__=x");
    // (an object literal `{ __proto__: "x" }` would set the prototype, so compare keys one by one)
    expect(Object.keys(res.body.query).sort()).toEqual(["__proto__", "price[$gt]", "sort"]);
    expect(res.body.query.sort).toBe("name");
    expect(res.body.query["price[$gt]"]).toBe("0");
    expect(Object.getOwnPropertyDescriptor(res.body.query, "__proto__")?.value).toBe("x");
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});
