import createClient from "openapi-fetch";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiFetch, onSignedOut, resetApiState, unwrap } from "./client";
import type { paths } from "./schema";

const BASE = "http://localhost";
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const apiError = (status: number, code: string, message = code, extra: object = {}) => json(status, { error: { code, message, requestId: "req-1", ...extra } });

type Call = { url: string; method: string; csrf: string | null; body: string | null };
/** A fake API: answers each call with the next scripted response for its path, and records what was sent. */
function fakeApi(script: Record<string, (Response | (() => Response))[]>) {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", async (input: Request | string, init?: RequestInit) => {
    const req = typeof input === "string" ? new Request(new URL(input, BASE), init) : input;
    const path = new URL(req.url).pathname;
    calls.push({ url: path, method: req.method, csrf: req.headers.get("x-csrf-token"), body: req.method === "GET" ? null : await req.text() });
    const next = script[path]?.shift();
    if (!next) throw new Error(`no scripted answer for ${req.method} ${path}`);
    return typeof next === "function" ? next() : next;
  });
  return calls;
}
const post = (path: string, body: object) => new Request(BASE + path, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } });
const get = (path: string) => new Request(BASE + path);

beforeEach(() => resetApiState());
afterEach(() => vi.unstubAllGlobals());

describe("apiFetch", () => {
  it("reads without a CSRF token; changes get one token, fetched once and reused", async () => {
    const calls = fakeApi({ "/api/v1/products": [json(200, { items: [] })], "/api/v1/auth/csrf": [json(200, { csrfToken: "t1" })], "/api/v1/cart/items": [json(200, {}), json(200, {})] });
    await apiFetch(get("/api/v1/products"));
    await apiFetch(post("/api/v1/cart/items", { variantId: "v1", quantity: 1 }));
    await apiFetch(post("/api/v1/cart/items", { variantId: "v2", quantity: 1 }));
    expect(calls.map((c) => `${c.method} ${c.url} ${c.csrf ?? "-"}`)).toEqual(["GET /api/v1/products -", "GET /api/v1/auth/csrf -", "POST /api/v1/cart/items t1", "POST /api/v1/cart/items t1"]);
  });

  it("keeps the rotated token that sign-in returns", async () => {
    const calls = fakeApi({ "/api/v1/auth/csrf": [json(200, { csrfToken: "before" })], "/api/v1/auth/login": [json(200, { status: "signed_in", csrfToken: "after" })], "/api/v1/cart/items": [json(200, {})] });
    await apiFetch(post("/api/v1/auth/login", { email: "a@b.c", password: "x" }));
    await apiFetch(post("/api/v1/cart/items", {}));
    expect(calls.filter((c) => c.method === "POST").map((c) => c.csrf)).toEqual(["before", "after"]);
  });

  it("an expired CSRF token: a fresh one, then the same change again (same body)", async () => {
    const calls = fakeApi({
      "/api/v1/auth/csrf": [json(200, { csrfToken: "old" }), json(200, { csrfToken: "new" })],
      "/api/v1/cart/items": [apiError(403, "CSRF_INVALID"), json(200, { ok: true })]
    });
    const res = await apiFetch(post("/api/v1/cart/items", { variantId: "v1", quantity: 2 }));
    expect(res.status).toBe(200);
    const sent = calls.filter((c) => c.url === "/api/v1/cart/items");
    expect(sent.map((c) => c.csrf)).toEqual(["old", "new"]);
    expect(sent.map((c) => c.body)).toEqual([JSON.stringify({ variantId: "v1", quantity: 2 }), JSON.stringify({ variantId: "v1", quantity: 2 })]);
  });

  it("an expired sign-in pass: one refresh for every request waiting, then each is sent again", async () => {
    let refreshes = 0;
    const calls = fakeApi({
      "/api/v1/auth/csrf": [json(200, { csrfToken: "t" })],
      "/api/v1/auth/refresh": [() => (refreshes++, json(200, { user: { id: "u1" } }))],
      "/api/v1/orders": [apiError(401, "UNAUTHORIZED"), json(200, { items: ["o1"] })],
      "/api/v1/wishlist": [apiError(401, "UNAUTHORIZED"), json(200, { items: ["w1"] })]
    });
    const [orders, wishlist] = await Promise.all([apiFetch(get("/api/v1/orders")), apiFetch(get("/api/v1/wishlist"))]);
    expect([orders.status, wishlist.status]).toEqual([200, 200]);
    expect(refreshes).toBe(1);
    expect(calls.find((c) => c.url === "/api/v1/auth/refresh")?.csrf).toBe("t");
  });

  it("409 from refresh (another tab refreshed first): just send the request again", async () => {
    fakeApi({ "/api/v1/auth/csrf": [json(200, { csrfToken: "t" })], "/api/v1/auth/refresh": [apiError(409, "CONFLICT")], "/api/v1/orders": [apiError(401, "UNAUTHORIZED"), json(200, { items: [] })] });
    expect((await apiFetch(get("/api/v1/orders"))).status).toBe(200);
  });

  it("refresh says signed out: the listeners hear it and the 401 comes back", async () => {
    fakeApi({ "/api/v1/auth/csrf": [json(200, { csrfToken: "t" })], "/api/v1/auth/refresh": [apiError(401, "UNAUTHORIZED")], "/api/v1/orders": [apiError(401, "UNAUTHORIZED")] });
    const heard = vi.fn();
    const stop = onSignedOut(heard);
    const res = await apiFetch(get("/api/v1/orders"));
    stop();
    expect(res.status).toBe(401);
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it("no refresh for the sign-in calls themselves (a 401 there is the real answer)", async () => {
    const calls = fakeApi({ "/api/v1/auth/csrf": [json(200, { csrfToken: "t" })], "/api/v1/auth/login": [apiError(401, "INVALID_CREDENTIALS", "Wrong email or password.")] });
    expect((await apiFetch(post("/api/v1/auth/login", {}))).status).toBe(401);
    expect(calls.some((c) => c.url === "/api/v1/auth/refresh")).toBe(false);
  });
});

describe("unwrap and ApiError", () => {
  const client = createClient<paths>({ baseUrl: BASE, fetch: apiFetch });

  it("returns typed data", async () => {
    fakeApi({ "/health": [json(200, { status: "ok", uptimeSeconds: 3, version: "98290c4" })] });
    const health = await unwrap(client.GET("/health"));
    expect(health.version).toBe("98290c4");
  });

  it("turns the API's error into an ApiError with the code, the field messages and the request id", async () => {
    fakeApi({ "/api/v1/auth/csrf": [json(200, { csrfToken: "t" })], "/api/v1/auth/register": [apiError(400, "VALIDATION_ERROR", "Some fields are invalid", { fields: [{ path: "email", message: "Enter a valid email" }] })] });
    const err = await unwrap(client.POST("/api/v1/auth/register", { body: { name: "Maria", email: "nope", password: "x" } })).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 400, code: "VALIDATION_ERROR", requestId: "req-1", message: "Some fields are invalid" });
    expect((err as ApiError).field("email")).toBe("Enter a valid email");
  });

  it("no connection: a NETWORK error with a plain message", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("Failed to fetch");
    });
    const err = await unwrap(client.GET("/health")).catch((e: unknown) => e);
    expect(err).toMatchObject({ code: "NETWORK", status: 0 });
    expect((err as ApiError).message).toMatch(/Can't reach Vendora/);
  });
});
