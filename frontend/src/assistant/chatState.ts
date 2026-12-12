import type { components } from "@/api/schema";
import type { AiCards, ChatEvent } from "./stream";

// What the chat panel knows, as plain data (no network, no React), so the rules are unit-tested in chatState.test.ts.

export type AiStatus = components["schemas"]["AiStatus"];
export type Conversation = components["schemas"]["AiConversation"];
export type SavedMessage = components["schemas"]["AiMessage"];

export type Answer = {
  key: string;
  role: "assistant";
  text: string;
  cards: AiCards | null;
  state: "writing" | "done" | "stopped" | "failed";
  /** Writing: what it's looking up ("Searching products…"). Failed: why. */
  note: string | null;
};
export type Question = { key: string; role: "user"; text: string };
export type ChatMessage = Question | Answer;

export type Chat = {
  /** Every question (and every "new chat") gets the next number; news from an earlier one is ignored. */
  run: number;
  conversation: Conversation | null;
  messages: ChatMessage[];
  suggestions: string[];
};
export const EMPTY_CHAT: Chat = { run: 0, conversation: null, messages: [], suggestions: [] };

export type ChatAction =
  | { type: "reset" }
  /** A question was sent. `messages`: what stays above it. */
  | { type: "asked"; run: number; question: string; conversation: Conversation | null; messages: ChatMessage[] }
  | { type: "conversation"; run: number; conversation: Conversation }
  | { type: "event"; run: number; event: ChatEvent }
  | { type: "stopped"; run: number }
  | { type: "failed"; run: number; message: string }
  /** The API refused the question before answering (daily limit, resting, full): it leaves the chat again. */
  | { type: "refused"; run: number; chatFull: boolean };

export const LOST_CONNECTION = "The connection was lost before the answer was finished. Please try again.";

const answerOf = (chat: Chat): Answer | null => {
  const last = chat.messages.at(-1);
  return last?.role === "assistant" ? last : null;
};
export const isWriting = (chat: Chat): boolean => answerOf(chat)?.state === "writing";

const withAnswer = (chat: Chat, change: Partial<Answer>): Chat => {
  const answer = answerOf(chat);
  return answer ? { ...chat, messages: [...chat.messages.slice(0, -1), { ...answer, ...change }] } : chat;
};

export function reduceChat(chat: Chat, action: ChatAction): Chat {
  if (action.type === "reset") return { ...EMPTY_CHAT, run: chat.run + 1 };
  if (action.type === "asked")
    return {
      run: action.run,
      conversation: action.conversation,
      messages: [
        ...action.messages,
        { key: `q${action.run}`, role: "user", text: action.question },
        { key: `a${action.run}`, role: "assistant", text: "", cards: null, state: "writing", note: null }
      ],
      suggestions: []
    };
  if (action.run !== chat.run) return chat;
  switch (action.type) {
    case "conversation":
      return { ...chat, conversation: action.conversation };
    case "stopped":
      return isWriting(chat) ? withAnswer(chat, { state: "stopped", note: null }) : chat;
    case "failed":
      return isWriting(chat) ? withAnswer(chat, { state: "failed", note: action.message }) : chat;
    case "refused":
      return {
        ...chat,
        messages: chat.messages.slice(0, -2),
        conversation: chat.conversation && action.chatFull ? { ...chat.conversation, questionsLeft: 0 } : chat.conversation
      };
    case "event":
      return isWriting(chat) ? reduceEvent(chat, action.event) : chat;
  }
}

function reduceEvent(chat: Chat, e: ChatEvent): Chat {
  switch (e.type) {
    case "status":
      return withAnswer(chat, { note: e.text });
    case "text":
      return withAnswer(chat, { text: (answerOf(chat)?.text ?? "") + e.delta, note: null });
    case "discard":
      return withAnswer(chat, { text: "", cards: null });
    case "cards":
      return withAnswer(chat, { cards: { products: e.products, orders: e.orders, tables: e.tables } });
    case "error":
      return withAnswer(chat, { state: "failed", note: e.message });
    case "done":
      return {
        ...withAnswer(chat, { state: "done", note: null }),
        suggestions: e.suggestions,
        conversation: chat.conversation && { ...chat.conversation, questionsLeft: e.questionsLeftInChat }
      };
  }
}

/**
 * A chat read back from the API (after a page refresh). A question whose answer was stopped or failed has no answer
 * saved: it shows as stopped, and when the same question was asked again right after, only once.
 */
export function savedMessages(rows: SavedMessage[]): ChatMessage[] {
  const out: ChatMessage[] = [];
  rows.forEach((row, i) => {
    if (row.role === "assistant") {
      out.push({ key: row.id, role: "assistant", text: row.text, cards: row.cards, state: "done", note: null });
      return;
    }
    const next = rows[i + 1];
    if (next?.role === "user" && next.text === row.text) return;
    out.push({ key: row.id, role: "user", text: row.text });
    if (next?.role !== "assistant") out.push({ key: `${row.id}-none`, role: "assistant", text: "", cards: null, state: "stopped", note: null });
  });
  return out;
}

/** Try again: the last question, and the chat without it (and without its unfinished answer). */
export function lastQuestion(messages: ChatMessage[]): { question: string; before: ChatMessage[] } | null {
  const at = messages.findLastIndex((m) => m.role === "user");
  const q = messages[at];
  return q ? { question: q.text, before: messages.slice(0, at) } : null;
}

/** Why no question can be asked now. Figma "AI Chat States". */
export type Pause = { reason: "ai_off" | "ai_resting" | "ai_daily_limit" | "chat_full"; tone: "info" | "ai"; title: string; text: string; placeholder: string };
export function pauseOf(status: AiStatus | undefined, questionsLeftInChat: number | null): Pause | null {
  const midnight = "Questions are paused until midnight";
  const rest = status?.scope === "shopper" ? "Search and browsing work as usual." : "Everything else works as usual.";
  switch (status?.reason) {
    case "ai_off":
      return { reason: "ai_off", tone: "ai", title: "Vendora AI isn't available yet", text: rest, placeholder: "Vendora AI isn't available yet" };
    case "ai_resting":
      return { reason: "ai_resting", tone: "ai", title: "Vendora AI is resting for today", text: `It'll be back at midnight (Philippine time). ${rest}`, placeholder: midnight };
    case "ai_daily_limit":
      return {
        reason: "ai_daily_limit",
        tone: "info",
        title: `You've used today's ${status.questionsPerDay} questions`,
        text: `Vendora AI is back at midnight (Philippine time).${status.signedIn ? "" : " Signed in, you get 30 a day."}`,
        placeholder: midnight
      };
  }
  if (questionsLeftInChat === 0) return { reason: "chat_full", tone: "info", title: "This chat is full", text: "A chat holds 20 questions. Start a new chat to keep asking.", placeholder: "Start a new chat to keep asking" };
  return null;
}

/** Under the question box. The count shows for visitors (Figma), and for anyone with only a few left. */
export function footNote(status: AiStatus | undefined): string {
  const careful = "Vendora AI can make mistakes. Check important info.";
  if (!status?.available || (status.signedIn && status.questionsLeftToday > 5)) return careful;
  return `${status.questionsLeftToday} of ${status.questionsPerDay} questions left today · ${careful}`;
}

/** The first message of an empty chat, and ideas to start with. */
export function greeting(firstName: string | null): { text: string; ideas: string[] } {
  return firstName
    ? {
        text: `Hi ${firstName}! I can find products, compare options, check your orders and cart, and explain delivery, payments and returns.`,
        ideas: ["Where is my order?", "What's in my cart?", "Gift ideas under ₱2,500"]
      }
    : {
        text: "Hi! I can find products, compare options and explain delivery, payments and returns. Sign in to ask about your orders and cart.",
        ideas: ["Gift ideas under ₱2,500", "How much is delivery?", "Which payment methods can I use?"]
      };
}

const count = new Intl.NumberFormat("en-PH");
/** Figma's "Sources" line under product cards. The cards are read from the database when they're shown. */
export function sourcesLine(products: { ratingCount: number }[]): string {
  const ratings = products.reduce((sum, p) => sum + p.ratingCount, 0);
  return `Based on product details${ratings > 0 ? ` and ${count.format(ratings)} ${ratings === 1 ? "rating" : "ratings"}` : ""} · prices updated just now`;
}

/**
 * Once the answer is finished, a link to a product or order without a card isn't real (or no longer on sale, or not this
 * person's): its words stay, without the link. The API sends at most 6 product and 3 order cards.
 */
export function isRealLink(to: string, cards: AiCards | null): boolean {
  const product = /^\/products\/([^/?#]+)/i.exec(to)?.[1]?.toLowerCase();
  if (product) return (cards?.products.length ?? 0) >= 6 || Boolean(cards?.products.some((p) => p.id === product));
  const order = /^\/orders\/(VD-\d+)/i.exec(to)?.[1]?.toUpperCase();
  if (order) return (cards?.orders.length ?? 0) >= 3 || Boolean(cards?.orders.some((o) => o.number.toUpperCase() === order));
  return true;
}
