import createClient from "openapi-fetch";
import type { paths } from "./schema";
import { watchRequest } from "./serverWake";

/**
 * The one way the website talks to the API. Types come from backend/openapi/openapi.yaml (`npm run api:types`), so a
 * changed endpoint is a compile error, not a broken page. The wrapper below follows the API's rules (backend README):
 *
 * - Cookies: the API lives at /api on the website's own address (Vite in development, Vercel in production pass it
 *   on), so the httpOnly sign-in cookies are first-party and sent automatically. Nothing is kept in localStorage.
 * - CSRF: every change (POST/PUT/PATCH/DELETE) carries X-CSRF-Token, fetched once from GET /api/v1/auth/csrf. Sign-in and
 *   sign-out rotate it and return the new one as `csrfToken`, which is picked up from the response. A 403 CSRF_INVALID
 *   (an expired token) gets a fresh token and one more try.
 * - Expired sign-in pass (401): one POST /api/v1/auth/refresh for all requests waiting at that moment, then each is
 *   sent again. 409 there means another tab refreshed first, so the request is simply sent again; 401 means signed out.
 */

const UNSAFE = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const CSRF_URL = "/api/v1/auth/csrf";
const REFRESH_URL = "/api/v1/auth/refresh";
/** No refresh-and-retry for these: they are how you get signed in (a 401 there is the real answer). */
const NO_REFRESH = [
  REFRESH_URL,
  "/api/v1/auth/login",
  "/api/v1/auth/register",
  "/api/v1/auth/verify-email",
  "/api/v1/auth/2fa/verify",
  "/api/v1/auth/google/link", // 401 = wrong password
  "/api/v1/auth/reset-password",
  "/api/v1/auth/logout"
];

/** The API's error format: { error: { code, message, requestId, fields?, details? } }. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId: string | undefined;
  readonly fields: { path: string; message: string }[];
  readonly details: Record<string, unknown>;
  constructor(status: number, body: unknown) {
    const e = (body && typeof body === "object" && "error" in body ? (body as { error: Record<string, unknown> }).error : null) ?? {};
    super(typeof e.message === "string" ? e.message : status === 0 ? "Can't reach Vendora right now. Check your connection and try again." : "Something went wrong. Please try again.");
    this.name = "ApiError";
    this.status = status;
    this.code = typeof e.code === "string" ? e.code : status === 0 ? "NETWORK" : "UNKNOWN";
    this.requestId = typeof e.requestId === "string" ? e.requestId : undefined;
    this.fields = Array.isArray(e.fields) ? (e.fields as { path: string; message: string }[]) : [];
    this.details = e.details && typeof e.details === "object" ? (e.details as Record<string, unknown>) : {};
  }
  /** The message for one form field ("email"), shown inline next to it. */
  field(path: string): string | undefined {
    return this.fields.find((f) => f.path === path)?.message;
  }
}

// ---- state shared by every request in this tab ----
let csrfToken: string | null = null;
let csrfLoading: Promise<string> | null = null;
let refreshing: Promise<"refreshed" | "signed_out"> | null = null;
const signedOutListeners = new Set<() => void>();

/** Called when a refresh says the person is signed out (the app clears the signed-in user). */
export function onSignedOut(listener: () => void): () => void {
  signedOutListeners.add(listener);
  return () => signedOutListeners.delete(listener);
}

/** For tests: forget the token and any refresh in progress. */
export function resetApiState(): void {
  csrfToken = null;
  csrfLoading = null;
  refreshing = null;
}

const pathOf = (url: string) => new URL(url, "http://local").pathname;
/** A Response can't have status 0, so a failed connection is passed on as 599 "network" (unwrap → ApiError NETWORK). */
const NETWORK_STATUS = 599;

async function readCode(res: Response): Promise<string | undefined> {
  try {
    const body: unknown = await res.clone().json();
    const code = body && typeof body === "object" && "error" in body ? (body as { error: { code?: unknown } }).error.code : undefined;
    return typeof code === "string" ? code : undefined;
  } catch {
    return undefined;
  }
}

/** Sign-in, sign-out and similar answers carry the rotated CSRF token. */
async function keepCsrf(res: Response): Promise<void> {
  if (!res.headers.get("content-type")?.includes("application/json")) return;
  try {
    const body: unknown = await res.clone().json();
    if (body && typeof body === "object" && "csrfToken" in body && typeof (body as { csrfToken: unknown }).csrfToken === "string") {
      csrfToken = (body as { csrfToken: string }).csrfToken;
    }
  } catch {
    // not JSON after all
  }
}

function getCsrf(): Promise<string> {
  if (csrfToken) return Promise.resolve(csrfToken);
  csrfLoading ??= watchRequest(fetch(CSRF_URL, { credentials: "same-origin", headers: { accept: "application/json" } }))
    .then(async (res) => {
      if (!res.ok) throw new ApiError(res.status, await res.json().catch(() => null));
      const body = (await res.json()) as { csrfToken: string };
      csrfToken = body.csrfToken;
      return csrfToken;
    })
    .finally(() => {
      csrfLoading = null;
    });
  return csrfLoading;
}

function refreshOnce(): Promise<"refreshed" | "signed_out"> {
  refreshing ??= (async () => {
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await watchRequest(fetch(REFRESH_URL, { method: "POST", credentials: "same-origin", headers: { "x-csrf-token": await getCsrf(), accept: "application/json" } }));
      if (res.ok || res.status === 409) return "refreshed" as const; // 409: another tab refreshed a moment ago
      if (res.status === 403 && (await readCode(res)) === "CSRF_INVALID") {
        csrfToken = null;
        continue;
      }
      return "signed_out" as const;
    }
    return "signed_out" as const;
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

/** fetch for the API: CSRF header, rotated tokens, one refresh-and-retry on 401, one new token on CSRF_INVALID. */
export async function apiFetch(input: Request): Promise<Response> {
  const unsafe = UNSAFE.has(input.method);
  const path = pathOf(input.url);
  const template = input.clone(); // each try sends its own copy (a body can be read once)
  const send = async (): Promise<Response> => {
    const req = template.clone();
    if (unsafe) req.headers.set("x-csrf-token", await getCsrf());
    let res: Response;
    try {
      res = await watchRequest(fetch(req)); // "waking up the server" notice when it takes long (serverWake.ts)
    } catch {
      return new Response(null, { status: NETWORK_STATUS, statusText: "network" });
    }
    await keepCsrf(res);
    return res;
  };

  let res = await send();
  if (unsafe && res.status === 403 && (await readCode(res)) === "CSRF_INVALID") {
    csrfToken = null;
    res = await send();
  }
  if (res.status === 401 && !NO_REFRESH.includes(path)) {
    const outcome = await refreshOnce();
    if (outcome === "refreshed") res = await send();
    else for (const listener of signedOutListeners) listener();
  }
  return res;
}

export const api = createClient<paths>({ baseUrl: "", credentials: "same-origin", fetch: apiFetch });

/**
 * Turns an openapi-fetch result into data or an ApiError (what TanStack Query expects), e.g.
 *   const me = await unwrap(api.GET("/api/v1/auth/me"));
 */
export async function unwrap<T>(call: Promise<{ data?: T; error?: unknown; response: Response }>): Promise<T> {
  const { data, error, response } = await call;
  if (response.status === NETWORK_STATUS && response.statusText === "network") throw new ApiError(0, null);
  if (error !== undefined || !response.ok) throw new ApiError(response.status, error ?? null);
  return data as T;
}
