import { expect, type Page, type Route } from "@playwright/test";
import { DEALS } from "./catalogData";
import { json } from "./fakeApi";

// Vendora AI, faked: the chats and limits of the real API (backend assistant.service.ts), and an answer the test writes
// piece by piece. No AI service is ever called.
// - GET /ai/status, POST /ai/conversations, GET /ai/conversations/:id (what was asked and answered so far);
// - POST /ai/conversations/:id/messages: refuses like the API (limits, a full chat, 404), or opens the answer's stream.
//   Playwright can only send a whole answer at once, so the page's fetch is wrapped: the request really goes out (and is
//   checked here), and its answer is a stream the test fills with emit().

type Reason = "ai_off" | "ai_resting" | "ai_daily_limit" | null;
type Row = { role: "user" | "assistant"; text: string; cards: unknown };
export type FakeChat = { id: string; scope: string; productId: string | null; signedIn: boolean; questions: number; rows: Row[] };
type Cards = { products?: unknown[]; orders?: unknown[]; tables?: unknown[] };

export const chatId = (n: number) => `0193c0de-0000-7000-a000-${String(n).padStart(12, "0")}`;
const ASK = /\/api\/v1\/ai\/conversations\/([^/]+)\/messages$/;
const ONE = /\/api\/v1\/ai\/conversations\/([^/]+)$/;

type StreamWindow = Window & { fakeAnswer?: { push: (text: string) => void; end: () => void; cut: () => void; stopped: boolean } };

/** `perDay`: 10 signed out, 30 signed in, and 50 for "Ask your data" (sellers and admins). */
export async function fakeAi(page: Page, { signedIn = false, ...more }: { signedIn?: boolean; perDay?: number } = {}) {
  const perDay = more.perDay ?? (signedIn ? 30 : 10);
  const s = {
    reason: null as Reason,
    perDay,
    leftToday: perDay,
    perChat: 20,
    /** False: the API takes this person for a visitor (their sign-in pass ran out); GET /auth/me puts it right. */
    passValid: true,
    /** True: the session itself ended (signed out on another device), so the pass can't be renewed. */
    sessionOver: false,
    /** How often the pass was renewed (POST /auth/refresh). */
    renewed: 0,
    /** Refuses the next question: [status, code, reason, message]. */
    refuse: null as [number, string, string | null, string] | null,
    statusFails: 0,
    /** Seller and admin chats: why this account may not use them. */
    forbidden: null as string | null,
    chats: new Map<string, FakeChat>(),
    /** Every question that reached the API, with its chat. */
    asked: [] as { chat: string; question: string; csrf: string | undefined }[],
    started: [] as { scope: string; productId: string | null }[],
    emit: (type: string, data: object = {}) => page.evaluate((t) => (window as StreamWindow).fakeAnswer?.push(t), `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`),
    /** Raw text of the stream, to cut an event in two. */
    raw: (text: string) => page.evaluate((t) => (window as StreamWindow).fakeAnswer?.push(t), text),
    /** The connection breaks before the answer is finished. */
    cut: () => page.evaluate(() => (window as StreamWindow).fakeAnswer?.cut()),
    /** The connection closes normally, but too early (a server that restarts). */
    end: () => page.evaluate(() => (window as StreamWindow).fakeAnswer?.end()),
    stopped: () => page.evaluate(() => (window as StreamWindow).fakeAnswer?.stopped ?? false),
    /** Waits until question number `n` has reached the API and its answer can be written. */
    waitForQuestion: async (n: number) => {
      await expect.poll(() => s.asked.length).toBe(n);
      await page.waitForFunction((k) => (window as StreamWindow & { fakeAnswers?: number }).fakeAnswers === k, n);
    },
    /** The whole answer: text, cards, then "done" (which counts the question). */
    answer: async (text: string, cards: Cards = {}, suggestions = ["Compare these", "How much is delivery?"]) => {
      const last = s.asked.at(-1);
      const chat = last && s.chats.get(last.chat);
      if (!chat) throw new Error("no question was asked");
      const all = { products: cards.products ?? [], orders: cards.orders ?? [], tables: cards.tables ?? [] };
      chat.rows.push({ role: "assistant", text, cards: all });
      await s.emit("text", { delta: text });
      if (all.products.length || all.orders.length || all.tables.length) await s.emit("cards", all);
      await s.emit("done", { messageId: `m${s.asked.length}`, suggestions, questionsLeftToday: s.leftToday, questionsLeftInChat: s.perChat - chat.questions });
      await page.evaluate(() => (window as StreamWindow).fakeAnswer?.end());
    }
  };

  await page.addInitScript((pattern) => {
    const real = window.fetch.bind(window);
    const w = window as StreamWindow & { fakeAnswers?: number };
    w.fakeAnswers = Number(sessionStorage.getItem("fakeAnswers") ?? 0);
    window.fetch = async (input, init) => {
      const req = new Request(input, init);
      const res = await real(req.clone());
      if (!new RegExp(pattern).test(new URL(req.url).pathname) || !res.ok) return res;
      const encoder = new TextEncoder();
      const body = new ReadableStream<Uint8Array>({
        start(c) {
          w.fakeAnswer = { push: (t) => c.enqueue(encoder.encode(t)), end: () => c.close(), cut: () => c.error(new TypeError("network error")), stopped: false };
          const answer = w.fakeAnswer;
          req.signal.addEventListener("abort", () => {
            answer.stopped = true;
            c.error(new DOMException("aborted", "AbortError"));
          });
        }
      });
      w.fakeAnswers = (w.fakeAnswers ?? 0) + 1;
      sessionStorage.setItem("fakeAnswers", String(w.fakeAnswers));
      return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
    };
  }, ASK.source);

  const me = () => signedIn && s.passValid;
  const view = (c: FakeChat) => ({
    id: c.id,
    scope: c.scope,
    title: c.rows[0]?.text ?? null,
    productId: c.productId,
    signedIn: c.signedIn,
    questionCount: c.questions,
    questionsLeft: s.perChat - c.questions,
    createdAt: "2026-12-05T02:00:00.000Z",
    lastMessageAt: "2026-12-05T02:00:00.000Z"
  });
  const error = (route: Route, status: number, code: string, message: string, reason: string | null = null) => json(route, status, { error: { code, message, requestId: "r1", ...(reason ? { details: { reason } } : {}) } });
  const missing = (route: Route) => error(route, 404, "NOT_FOUND", "This chat doesn't exist or was deleted.");

  // After fakeApi's routes (the last one added is asked first).
  await page.route("**/api/v1/auth/me", async (route) => {
    s.passValid = true; // client.ts renews the pass when this says 401; here it's simply right again
    await route.fallback();
  });
  if (signedIn) {
    await page.route("**/api/v1/auth/refresh", (route) => {
      if (s.sessionOver) return route.fallback();
      s.passValid = true;
      s.renewed++;
      return json(route, 200, { ok: true });
    });
  }
  await page.route("**/api/v1/ai/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const at = `${req.method()} ${url.pathname.replace("/api/v1/ai", "")}`;
    // Seller and admin chats need an account: 401 without one, 403 when it may not use them (backend ensureStaff).
    const scope = at === "GET /status" ? (url.searchParams.get("scope") ?? "shopper") : at === "POST /conversations" ? ((req.postDataJSON() as { scope?: string } | null)?.scope ?? "shopper") : "shopper";
    if (scope !== "shopper" && !me()) return error(route, 401, "UNAUTHORIZED", "Please sign in to continue.");
    if (scope !== "shopper" && s.forbidden) return error(route, 403, "FORBIDDEN", s.forbidden);
    if (at === "GET /status") {
      if (s.statusFails > 0) {
        s.statusFails--;
        return error(route, 503, "SERVICE_UNAVAILABLE", "Vendora is busy right now. Please try again in a moment.");
      }
      const visitor = !me();
      return json(route, 200, {
        scope: url.searchParams.get("scope") ?? "shopper",
        available: s.reason === null,
        reason: s.reason,
        resting: s.reason === "ai_resting",
        signedIn: !visitor,
        questionsPerDay: visitor ? 10 : s.perDay,
        questionsLeftToday: s.leftToday,
        questionsPerChat: s.perChat,
        resetsInSeconds: s.reason ? 3600 : null
      });
    }
    if (at === "POST /conversations") {
      const body = (req.postDataJSON() ?? {}) as { scope?: string; productId?: string };
      const chat: FakeChat = { id: chatId(s.chats.size + 1), scope: body.scope ?? "shopper", productId: body.productId ?? null, signedIn: me(), questions: 0, rows: [] };
      s.chats.set(chat.id, chat);
      s.started.push({ scope: chat.scope, productId: chat.productId });
      return json(route, 201, { conversation: view(chat) });
    }
    const asked = ASK.exec(url.pathname)?.[1];
    if (asked && req.method() === "POST") {
      if (s.refuse) {
        const [status, code, reason, message] = s.refuse;
        s.refuse = null;
        return error(route, status, code, message, reason);
      }
      const chat = s.chats.get(asked);
      if (!chat || (chat.signedIn && !me())) return missing(route);
      const { question } = req.postDataJSON() as { question: string };
      chat.questions++;
      s.leftToday--;
      chat.rows.push({ role: "user", text: question, cards: null });
      s.asked.push({ chat: asked, question, csrf: req.headers()["x-csrf-token"] });
      return route.fulfill({ status: 200, contentType: "text/event-stream", body: "" });
    }
    const one = ONE.exec(url.pathname)?.[1];
    if (one && req.method() === "GET") {
      const chat = s.chats.get(one);
      if (!chat || (chat.signedIn && !me())) return missing(route);
      return json(route, 200, { conversation: view(chat), messages: chat.rows.map((r, i) => ({ id: `${one}-${i}`, ...r, createdAt: "2026-12-05T02:00:00.000Z" })) });
    }
    return error(route, 404, "NOT_FOUND", `Not faked: ${at}`);
  });
  return s;
}

export const HEADPHONES = DEALS[0]!;
export const WATCH = DEALS[1]!;

const at = (d: number, h = 2) => `2026-12-${String(d).padStart(2, "0")}T${String(h).padStart(2, "0")}:00:00.000Z`;
/** The design's order card: shipped, on its way with LBC. */
export const ORDER = {
  id: "0193c0de-0000-7000-b000-000000000001",
  number: "VD-20931",
  status: "PLACED",
  itemCount: 2,
  totalCentavos: 1_249_800,
  packages: [
    {
      store: { slug: "peak-outdoors", name: "Peak Outdoors" },
      status: "SHIPPED",
      courier: "LBC",
      trackingNumber: "8841 2201",
      estimatedDelivery: { earliest: at(7), latest: at(9) },
      deliveredAt: null,
      steps: [
        { step: "ORDERED", at: at(2) },
        { step: "PREPARING", at: at(2, 3) },
        { step: "SHIPPED", at: at(4) },
        { step: "DELIVERED", at: null }
      ],
      firstItem: { title: "Hydra Steel Insulated Bottle 750ml", imageUrl: "/images/products/water-bottle.webp" }
    }
  ]
};
