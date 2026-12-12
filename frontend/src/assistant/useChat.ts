import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useEffectEvent, useMemo, useReducer, useRef, useState } from "react";
import { ApiError } from "@/api/client";
import { askQuestion, fetchChat, fetchStatus, startChat, type Scope } from "./assistantApi";
import { EMPTY_CHAT, isWriting, lastQuestion, LOST_CONNECTION, pauseOf, reduceChat, savedMessages, type AiStatus, type ChatMessage, type Conversation } from "./chatState";

// The chat's id, kept for this tab, so a page refresh doesn't lose the chat. Only the id: the API gives the messages
// back, and only to the same account or browser.
const keyOf = (scope: Scope) => `vendora.chat.${scope}`;
function readSaved(scope: Scope): string | null {
  try {
    return sessionStorage.getItem(keyOf(scope));
  } catch {
    return null;
  }
}
function writeSaved(scope: Scope, id: string | null): void {
  try {
    if (id) sessionStorage.setItem(keyOf(scope), id);
    else sessionStorage.removeItem(keyOf(scope));
  } catch {
    // Storage blocked: the chat just doesn't survive a refresh.
  }
}

type Asked = { question: string; productId?: string | undefined };

/**
 * One assistant's chat. `owner` is the signed-in person's id, null for a visitor, undefined while that isn't known yet.
 * A chat belongs to its owner: when that changes (signed in, signed out), it's cleared from the screen.
 * Closing the panel doesn't stop an answer; leaving the site, "Stop" and "New chat" do.
 */
export function useChat(scope: Scope, owner: string | null | undefined, open: boolean) {
  const client = useQueryClient();
  const signedIn = Boolean(owner);
  const [chat, dispatch] = useReducer(reduceChat, EMPTY_CHAT);
  const [draft, setDraft] = useState("");
  const [savedId, setSavedId] = useState(() => readSaved(scope));
  /** A question that waits until we know who's asking and whether the assistant can be used now. */
  const [waiting, setWaiting] = useState<Asked | null>(null);
  const connection = useRef<AbortController | null>(null);

  const [seenOwner, setSeenOwner] = useState(owner);
  if (owner !== seenOwner) {
    setSeenOwner(owner);
    if (seenOwner !== undefined) {
      dispatch({ type: "reset" });
      setSavedId(null);
      setDraft("");
    }
  }
  // Stops the answer when the owner changes or the site is left.
  useEffect(() => () => connection.current?.abort(), [owner]);

  const statusKey = useMemo(() => ["ai", "status", scope, owner ?? null], [scope, owner]);
  const status = useQuery({ queryKey: statusKey, queryFn: () => fetchStatus(scope, signedIn), enabled: open && owner !== undefined, staleTime: 0 });
  const restoring = chat.run === 0 && savedId !== null;
  const saved = useQuery({
    queryKey: ["ai", "chat", savedId, owner ?? null],
    queryFn: () => fetchChat(savedId ?? "", signedIn),
    enabled: open && owner !== undefined && restoring,
    // Read once: from then on the panel keeps the chat itself.
    staleTime: Infinity,
    gcTime: 0
  });

  const savedChat = restoring ? saved.data : null;
  const messages = useMemo(() => (savedChat ? savedMessages(savedChat.messages) : chat.messages), [savedChat, chat.messages]);
  const conversation = savedChat ? savedChat.conversation : chat.conversation;
  const writing = isWriting(chat);
  const ready = owner !== undefined && status.isSuccess && !(restoring && saved.isPending);
  const pause = pauseOf(status.data, conversation?.questionsLeft ?? null);

  // A stopped or failed question counted too: ask again how many are left.
  const recount = () => void client.invalidateQueries({ queryKey: statusKey });

  const run = async ({ question, productId }: Asked, before: ChatMessage[]) => {
    // "Ask about this product" starts its own chat (the API tells Claude which product at the start), and so does a
    // question from a page when this chat is full.
    const fits = conversation !== null && conversation.questionsLeft > 0 && (!productId || conversation.productId === productId);
    const n = chat.run + 1;
    const control = new AbortController();
    connection.current?.abort();
    connection.current = control;
    dispatch({ type: "asked", run: n, question, conversation: fits ? conversation : null, messages: fits ? before : [] });

    const start = async () => {
      const started = await startChat(scope, signedIn, productId);
      if (!control.signal.aborted) {
        writeSaved(scope, started.id);
        dispatch({ type: "conversation", run: n, conversation: started });
      }
      return started;
    };
    const ask = (to: Conversation) => askQuestion(to.id, question, signedIn, control.signal);
    try {
      let events;
      if (fits) {
        events = await ask(conversation).catch(async (err: unknown) => {
          // The chat is gone (deleted 30 days after its last message, or the browser's cookies were cleared): a new one.
          if (!(err instanceof ApiError) || err.status !== 404) throw err;
          dispatch({ type: "asked", run: n, question, conversation: null, messages: [] });
          return ask(await start());
        });
      } else events = await ask(await start());

      let finished = false;
      for await (const event of events) {
        if (control.signal.aborted) return;
        dispatch({ type: "event", run: n, event });
        if (event.type === "error") {
          finished = true;
          recount();
        }
        if (event.type === "done") {
          finished = true;
          client.setQueryData<AiStatus>(statusKey, (s) => s && { ...s, questionsLeftToday: event.questionsLeftToday, ...(event.questionsLeftToday === 0 ? { available: false, reason: "ai_daily_limit" as const } : {}) });
        }
      }
      if (!finished) dispatch({ type: "failed", run: n, message: LOST_CONNECTION });
    } catch (err) {
      if (control.signal.aborted) return; // "Stop", "New chat" or signed out: already shown
      const reason = err instanceof ApiError ? err.details.reason : undefined;
      if (reason === "ai_off" || reason === "ai_resting" || reason === "ai_daily_limit" || reason === "chat_full") {
        dispatch({ type: "refused", run: n, chatFull: reason === "chat_full" });
        setDraft(question);
        if (reason !== "chat_full") client.setQueryData<AiStatus>(statusKey, (s) => s && { ...s, available: false, reason });
      } else {
        // Cut off while the answer was coming in (a browser's own error, not the API's): the connection.
        dispatch({ type: "failed", run: n, message: err instanceof ApiError ? err.message : LOST_CONNECTION });
      }
    }
  };

  const ask = (question: string, productId?: string) => {
    const asked = { question: question.trim(), productId };
    if (!asked.question) return;
    if (writing) return setDraft(asked.question); // one answer at a time: it waits in the question box
    if (!ready) return setWaiting(asked);
    if (pause && pause.reason !== "chat_full") return;
    void run(asked, messages);
  };

  // The waiting question goes out once everything above is known.
  const sendWaiting = useEffectEvent(() => {
    if (!waiting) return;
    setWaiting(null);
    ask(waiting.question, waiting.productId);
  });
  useEffect(() => {
    if (!waiting || !ready) return;
    const soon = setTimeout(sendWaiting, 0);
    return () => clearTimeout(soon);
  }, [waiting, ready]);

  return {
    messages,
    suggestions: chat.suggestions,
    status: status.data,
    /** The assistant's state couldn't be read (the API can't be reached). */
    problem: status.isError ? status.error : restoring && saved.isError ? saved.error : null,
    reload: () => void (status.isError ? status.refetch() : saved.refetch()),
    waiting: waiting?.question ?? null,
    ready,
    writing,
    pause,
    draft,
    setDraft,
    ask,
    stop: () => {
      connection.current?.abort();
      dispatch({ type: "stopped", run: chat.run });
      recount();
    },
    retry: () => {
      const last = lastQuestion(messages);
      if (last && !writing && !pause) void run({ question: last.question }, last.before);
    },
    newChat: () => {
      connection.current?.abort();
      dispatch({ type: "reset" });
      setSavedId(null);
      writeSaved(scope, null);
      setWaiting(null);
    }
  };
}

export type ChatApi = ReturnType<typeof useChat>;
