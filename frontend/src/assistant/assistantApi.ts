import { ApiError, api, unwrap } from "@/api/client";
import type { AiStatus, Conversation, SavedMessage } from "./chatState";
import type { ChatEvent } from "./stream";
import { readEvents } from "./stream";

/** Which assistant: the shopper's, or "Ask your data" for sellers and admins. */
export type Scope = AiStatus["scope"];

/**
 * The AI endpoints also answer signed-out visitors, so when the 15-minute sign-in pass has run out they don't say 401:
 * they answer as if nobody is signed in (no orders, other limits, "this chat doesn't exist"). When that happens to
 * someone who is signed in, GET /auth/me renews the pass (client.ts) and the request is made once more. If the session
 * really ended, that call says so and the whole app shows signed out.
 */
async function signedInCall<T>(signedIn: boolean, call: () => Promise<T>, answeredAsVisitor: (result: T) => boolean = () => false): Promise<T> {
  try {
    const result = await call();
    if (!signedIn || !answeredAsVisitor(result)) return result;
  } catch (err) {
    if (!signedIn || !(err instanceof ApiError) || err.status !== 404) throw err;
  }
  await unwrap(api.GET("/api/v1/auth/me"));
  return call();
}

export const fetchStatus = (scope: Scope, signedIn: boolean): Promise<AiStatus> =>
  signedInCall(
    signedIn,
    () => unwrap(api.GET("/api/v1/ai/status", { params: { query: { scope } } })),
    (s) => !s.signedIn
  );

export type SavedChat = { conversation: Conversation; messages: SavedMessage[] };
/** The chat from before a page refresh; null when it's gone (deleted after 30 days) or was started signed out and you're signed in now. */
export async function fetchChat(id: string, signedIn: boolean): Promise<SavedChat | null> {
  try {
    const chat = await signedInCall(signedIn, () => unwrap(api.GET("/api/v1/ai/conversations/{id}", { params: { path: { id } } })));
    return chat.conversation.signedIn === signedIn ? chat : null;
  } catch (err) {
    if (err instanceof ApiError && (err.status === 404 || err.status === 400)) return null;
    throw err;
  }
}

export const startChat = (scope: Scope, signedIn: boolean, productId: string | undefined): Promise<Conversation> =>
  signedInCall(
    signedIn,
    async () => (await unwrap(api.POST("/api/v1/ai/conversations", { body: { scope, ...(productId ? { productId } : {}) } }))).conversation,
    (c) => !c.signedIn
  );

/** Asks a question; the events come as the answer is written. Refusals (limits, a full chat) throw an ApiError first. */
export async function askQuestion(id: string, question: string, signedIn: boolean, signal: AbortSignal): Promise<AsyncGenerator<ChatEvent>> {
  const body = await signedInCall(signedIn, () =>
    unwrap(api.POST("/api/v1/ai/conversations/{id}/messages", { params: { path: { id } }, body: { question }, parseAs: "stream", signal }))
  );
  if (!body) throw new ApiError(0, null);
  return readEvents(body);
}
