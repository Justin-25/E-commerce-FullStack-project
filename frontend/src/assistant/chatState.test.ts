import { describe, expect, it } from "vitest";
import { EMPTY_CHAT, footNote, greeting, isRealLink, isWriting, lastQuestion, pauseOf, reduceChat, savedMessages, sourcesLine, type AiStatus, type Answer, type Chat, type ChatAction, type Conversation, type SavedMessage } from "./chatState";
import type { AiCards } from "./stream";

const conversation = (over: Partial<Conversation> = {}): Conversation => ({ id: "c1", scope: "shopper", title: null, productId: null, signedIn: false, questionCount: 0, questionsLeft: 20, createdAt: "", lastMessageAt: "", ...over });
const status = (over: Partial<AiStatus> = {}): AiStatus => ({ scope: "shopper", available: true, reason: null, resting: false, signedIn: false, questionsPerDay: 10, questionsLeftToday: 8, questionsPerChat: 20, resetsInSeconds: null, ...over });
const play = (actions: ChatAction[], from: Chat = EMPTY_CHAT) => actions.reduce(reduceChat, from);
const asked = (run = 1, question = "Hi?"): ChatAction => ({ type: "asked", run, question, conversation: conversation(), messages: [] });
const say = (event: Extract<ChatAction, { type: "event" }>["event"], run = 1): ChatAction => ({ type: "event", run, event });
const done = say({ type: "done", messageId: "m1", suggestions: ["More?"], questionsLeftToday: 7, questionsLeftInChat: 19 });
const answer = (chat: Chat) => chat.messages.at(-1) as Answer;

describe("the chat", () => {
  it("writes an answer piece by piece", () => {
    const looking = play([asked(), say({ type: "status", text: "Searching products…" })]);
    expect(answer(looking)).toMatchObject({ text: "", state: "writing", note: "Searching products…" });
    const writing = play([say({ type: "text", delta: "Hel" }), say({ type: "text", delta: "lo" })], looking);
    expect(answer(writing)).toMatchObject({ text: "Hello", state: "writing", note: null });
    const finished = play([done], writing);
    expect(answer(finished)).toMatchObject({ text: "Hello", state: "done" });
    expect(finished).toMatchObject({ suggestions: ["More?"], conversation: { questionsLeft: 19 } });
    expect([isWriting(writing), isWriting(finished)]).toEqual([true, false]);
  });

  it("a declined answer is cleared and replaced", () => {
    expect(answer(play([asked(), say({ type: "text", delta: "Half an ans" }), say({ type: "discard" }), say({ type: "text", delta: "Sorry, I can't help with that one." })])).text).toBe("Sorry, I can't help with that one.");
  });

  it("news from an earlier question, or after Stop, changes nothing", () => {
    const second = play([asked(1), asked(2, "Second?")]);
    expect(play([say({ type: "text", delta: "late" }, 1), { type: "failed", run: 1, message: "late" }], second)).toBe(second);
    const stopped = play([asked(), say({ type: "text", delta: "Hel" }), { type: "stopped", run: 1 }]);
    expect(answer(stopped)).toMatchObject({ text: "Hel", state: "stopped" });
    expect(play([say({ type: "text", delta: "lo" }), done], stopped)).toEqual(stopped);
    const fresh = play([{ type: "reset" }], second);
    expect(fresh).toMatchObject({ messages: [], conversation: null, run: 3 });
    expect(play([say({ type: "text", delta: "late" }, 2)], fresh)).toBe(fresh);
  });

  it("a refused question leaves the chat; a full chat has none left", () => {
    const one = play([asked(), done]);
    const two: ChatAction = { type: "asked", run: 2, question: "Two?", conversation: one.conversation, messages: one.messages };
    expect(play([two, { type: "refused", run: 2, chatFull: false }], one)).toMatchObject({ messages: one.messages, conversation: { questionsLeft: 19 } });
    expect(play([two, { type: "refused", run: 2, chatFull: true }], one).conversation?.questionsLeft).toBe(0);
  });

  it("a failed answer keeps what was written and says why; Try again asks the same", () => {
    const failed = play([asked(1, "First?"), say({ type: "text", delta: "Hel" }), say({ type: "error", message: "Vendora AI is busy right now." })]);
    expect(answer(failed)).toMatchObject({ text: "Hel", state: "failed", note: "Vendora AI is busy right now." });
    expect(lastQuestion(failed.messages)).toEqual({ question: "First?", before: [] });
    expect(lastQuestion([])).toBeNull();
  });
});

describe("a chat read back after a refresh", () => {
  const row = (id: string, role: "user" | "assistant", text: string): SavedMessage => ({ id, role, text, cards: null, createdAt: "" });
  const shown = (rows: SavedMessage[]) => savedMessages(rows).map((m) => (m.role === "user" ? `Q ${m.text}` : `A ${m.text || m.state}`));
  it("shows questions and answers; one without an answer was stopped", () => {
    expect(shown([row("1", "user", "One?"), row("2", "assistant", "First."), row("3", "user", "Two?"), row("4", "user", "Three?"), row("5", "assistant", "Third."), row("6", "user", "Four?")])).toEqual(["Q One?", "A First.", "Q Two?", "A stopped", "Q Three?", "A Third.", "Q Four?", "A stopped"]);
  });
  it("a question asked again after it failed shows once", () => {
    expect(shown([row("1", "user", "Same?"), row("2", "user", "Same?"), row("3", "assistant", "Yes.")])).toEqual(["Q Same?", "A Yes."]);
  });
});

describe("what the panel says", () => {
  it("why questions are paused", () => {
    expect(pauseOf(status(), 5)).toBeNull();
    expect(pauseOf(undefined, null)).toBeNull();
    expect(pauseOf(status({ available: false, reason: "ai_off" }), null)).toMatchObject({ title: "Vendora AI isn't available yet" });
    expect(pauseOf(status({ available: false, reason: "ai_resting" }), null)).toMatchObject({ title: "Vendora AI is resting for today" });
    expect(pauseOf(status({ available: false, reason: "ai_daily_limit" }), null)).toMatchObject({ title: "You've used today's 10 questions", text: "Vendora AI is back at midnight (Philippine time). Signed in, you get 30 a day." });
    expect(pauseOf(status({ available: false, reason: "ai_daily_limit", signedIn: true, questionsPerDay: 30 }), null)?.text).toBe("Vendora AI is back at midnight (Philippine time).");
    expect(pauseOf(status(), 0)).toMatchObject({ reason: "chat_full", title: "This chat is full" });
    // Sellers and admins don't "browse": the rest of their pages works.
    expect(pauseOf(status({ available: false, reason: "ai_off" }), null)?.text).toBe("Search and browsing work as usual.");
    expect(pauseOf(status({ scope: "seller", available: false, reason: "ai_off" }), null)?.text).toBe("Everything else works as usual.");
    expect(pauseOf(status({ scope: "admin", available: false, reason: "ai_resting" }), null)?.text).toBe("It'll be back at midnight (Philippine time). Everything else works as usual.");
    // Nothing can be asked today anyway: that comes before "start a new chat".
    expect(pauseOf(status({ available: false, reason: "ai_resting" }), 0)?.reason).toBe("ai_resting");
  });

  it("how many questions are left: always for visitors, only the last five signed in", () => {
    const careful = "Vendora AI can make mistakes. Check important info.";
    expect(footNote(status())).toBe(`8 of 10 questions left today · ${careful}`);
    expect(footNote(status({ signedIn: true, questionsPerDay: 30, questionsLeftToday: 6 }))).toBe(careful);
    expect(footNote(status({ signedIn: true, questionsPerDay: 30, questionsLeftToday: 5 }))).toBe(`5 of 30 questions left today · ${careful}`);
    expect([footNote(undefined), footNote(status({ available: false, reason: "ai_off" }))]).toEqual([careful, careful]);
  });

  it("hello, by name when signed in", () => {
    expect(greeting("Maria").text).toMatch(/^Hi Maria! .*orders and cart/);
    expect(greeting(null).text).toMatch(/Sign in to ask about your orders/);
    expect(greeting(null).ideas).not.toContain("Where is my order?");
  });

  it("what product cards are based on", () => {
    expect(sourcesLine([{ ratingCount: 2341 }, { ratingCount: 1571 }])).toBe("Based on product details and 3,912 ratings · prices updated just now");
    expect([sourcesLine([{ ratingCount: 1 }]), sourcesLine([{ ratingCount: 0 }])]).toEqual(["Based on product details and 1 rating · prices updated just now", "Based on product details · prices updated just now"]);
  });

  it("only links to products and orders that are really there", () => {
    const cards = { products: [{ id: "a1" }], orders: [{ number: "VD-21458" }], tables: [] } as unknown as AiCards;
    expect([isRealLink("/products/A1", cards), isRealLink("/products/zz", cards), isRealLink("/products/a1", null)]).toEqual([true, false, false]);
    expect([isRealLink("/orders/VD-21458", cards), isRealLink("/orders/VD-99999", cards)]).toEqual([true, false]);
    expect(isRealLink("/info/privacy", null)).toBe(true);
    // At most 6 products get a card, so a seventh link can be real.
    expect(isRealLink("/products/zz", { ...cards, products: Array.from({ length: 6 }, (_, i) => ({ id: `p${i}` })) } as unknown as AiCards)).toBe(true);
  });
});
