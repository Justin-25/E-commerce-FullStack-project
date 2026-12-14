import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { Icon } from "@/components/icons/Icon";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button, ButtonLink, IconButton } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { cn } from "@/lib/cn";
import { DESKTOP } from "@/lib/useMediaQuery";
import { plainAnswer } from "./answerText";
import { AnswerCards, AnswerText } from "./AnswerView";
import { footNote, type Answer } from "./chatState";
import type { ChatApi } from "./useChat";

/** The API's limit for one question. */
export const QUESTION_MAX = 1000;

type Props = {
  open: boolean;
  onClose: () => void;
  chat: ChatApi;
  /** What had focus when the panel was opened: it gets it back. */
  opener: () => HTMLElement | null;
  title: string;
  subtitle: string;
  /** The line with the lock: who can see what. */
  privacy: ReactNode;
  greeting: string;
  /** Questions to start with, while the chat is empty. */
  ideas: string[];
  /** The question box's name, for screen readers. */
  boxLabel: string;
  placeholder: string;
  /** Signed out: where "Sign in" goes (more questions a day). */
  signIn?: string | undefined;
};

/**
 * Figma "AI Assistant": a side panel from tablets up (440 wide), the whole screen on phones. Radix Dialog keeps focus
 * inside, closes with Escape and stops the page behind from scrolling. The chat itself lives in useChat, so closing the
 * panel keeps it (and lets an answer finish).
 */
export function ChatPanel({ open, onClose, chat, opener, title, subtitle, privacy, greeting, ideas, boxLabel, placeholder, signIn }: Props) {
  const content = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const lastMessage = chat.messages.at(-1);
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="vd-overlay fixed inset-0 z-50 bg-bg-inverse/55 max-md:hidden" />
        <Dialog.Content
          ref={content}
          aria-describedby={undefined}
          tabIndex={-1}
          className="vd-panel fixed inset-y-0 right-0 z-50 flex h-dvh w-full flex-col bg-bg-page shadow-xl outline-none md:w-[440px]"
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            // On a computer you can type at once. On a phone that would push the keyboard over the chat.
            const el = window.matchMedia(DESKTOP).matches && box.current && !box.current.disabled ? box.current : content.current;
            el?.focus();
          }}
          onCloseAutoFocus={(e) => {
            const el = opener();
            if (!el?.isConnected) return;
            e.preventDefault();
            el.focus();
          }}
        >
          <header className="flex flex-col gap-2 border-b border-border-ai bg-bg-ai-subtle px-2 pb-2.5 pt-[max(0.75rem,env(safe-area-inset-top))] md:px-5 md:pb-4 md:pt-4.5">
            <div className="flex items-center gap-2 md:gap-2.5">
              <Dialog.Close asChild>
                <IconButton icon="chevron-left" label="Close chat" className="md:hidden" />
              </Dialog.Close>
              <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-bg-ai text-icon-inverse">
                <Icon name="sparkles" size={18} />
              </span>
              <div className="flex min-w-0 flex-1 flex-col">
                <div className="flex items-center gap-1">
                  <Dialog.Title className="type-heading-h5 text-text-primary">{title}</Dialog.Title>
                  <Badge variant="ai" className="py-0">
                    Beta
                  </Badge>
                </div>
                <p className="truncate type-body-xs text-text-secondary">{subtitle}</p>
              </div>
              <IconButton
                icon="plus"
                label="New chat"
                disabled={chat.messages.length === 0}
                onClick={() => {
                  chat.newChat();
                  content.current?.focus(); // the button is switched off now: focus stays in the panel
                }}
              />
              <Dialog.Close asChild>
                <IconButton icon="x" label="Close chat" className="max-md:hidden" />
              </Dialog.Close>
            </div>
            <p className="flex items-start gap-2 px-2 type-body-xs text-text-secondary md:px-0">
              <Icon name="lock" size={14} className="mt-px text-icon-secondary" />
              <span>{privacy}</span>
            </p>
          </header>
          <Messages chat={chat} greeting={greeting} ideas={ideas} signIn={signIn} />
          <Announcer answer={lastMessage?.role === "assistant" ? lastMessage : null} />
          <Composer chat={chat} box={box} placeholder={placeholder} label={boxLabel} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Messages({ chat, greeting, ideas, signIn }: Pick<Props, "chat" | "greeting" | "ideas" | "signIn">) {
  const { messages, writing, pause } = chat;
  const last = messages.at(-1);
  const empty = messages.length === 0 && !chat.waiting;
  const chips = pause || writing || chat.waiting ? [] : empty ? ideas : chat.suggestions;

  // Keeps the newest words in view while an answer is written, unless the person scrolled up to read: then only a new
  // question goes back to the end. "At the end" is measured against the height before the new words came in.
  const scroller = useRef<HTMLDivElement>(null);
  const before = useRef({ height: 0, question: "" });
  const question = messages.findLast((m) => m.role === "user")?.key ?? "";
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const atEnd = before.current.height - el.scrollTop - el.clientHeight < 80;
    if (atEnd || question !== before.current.question) el.scrollTop = el.scrollHeight;
    before.current = { height: el.scrollHeight, question };
  });

  return (
    <div
      ref={scroller}
      tabIndex={0}
      role="region"
      aria-label="Chat"
      className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-4 py-4 -outline-offset-2 md:px-5 md:py-5"
    >
      {empty && chat.ready && !pause && <FromAi>{<p>{greeting}</p>}</FromAi>}
      {messages.map((m) =>
        m.role === "user" ? (
          <UserBubble key={m.key} text={m.text} />
        ) : (
          <AiAnswer key={m.key} answer={m} onStop={chat.stop} onRetry={m === last && !pause ? chat.retry : null} />
        )
      )}
      {chat.waiting && (
        <>
          <UserBubble text={chat.waiting} />
          {!chat.problem && <FromAi>{<Working text="Connecting…" />}</FromAi>}
        </>
      )}
      {!chat.ready && !chat.waiting && !chat.problem && (
        <p role="status" className="type-body-s text-text-secondary">
          Connecting…
        </p>
      )}
      {chat.problem && (
        <Alert
          tone="warning"
          role="alert"
          action={
            <Button size="s" variant="outline" onClick={chat.reload}>
              Try again
            </Button>
          }
        >
          {chat.problem.message}
        </Alert>
      )}
      {pause && (
        <div className="flex flex-col items-start gap-3">
          <Alert tone={pause.tone} role="status" title={pause.title} className="w-full">
            {pause.text}
          </Alert>
          {pause.reason === "chat_full" && (
            <Button icon="plus" onClick={chat.newChat}>
              Start a new chat
            </Button>
          )}
          {pause.reason === "ai_daily_limit" && signIn && (
            <ButtonLink to={signIn} variant="outline">
              Sign in
            </ButtonLink>
          )}
        </div>
      )}
      {chips.length > 0 && (
        <ul aria-label="Suggested questions" className={cn("flex gap-2 max-md:-mx-4 max-md:overflow-x-auto max-md:px-4 md:flex-wrap", !empty && "md:pl-10")}>
          {chips.map((q) => (
            <li key={q} className="shrink-0">
              <Chip ai onClick={() => chat.ask(q)}>
                {q}
              </Chip>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Screen readers: what's being looked up, then the whole answer once, when it's finished (not word by word). */
function Announcer({ answer }: { answer: Answer | null }) {
  const text = !answer ? "" : answer.state === "writing" ? (answer.note ?? "Vendora AI is answering…") : answer.state === "done" ? `Vendora AI: ${plainAnswer(answer.text, answer.cards?.tables)}` : "";
  return (
    <p role="status" className="sr-only">
      {text}
    </p>
  );
}

function UserBubble({ text }: { text: string }) {
  return (
    <p className="ml-auto max-w-[85%] whitespace-pre-line break-words rounded-xl rounded-br-sm bg-bg-inverse px-3.5 py-2.5 type-body-s text-text-inverse">
      <span className="sr-only">You: </span>
      {text}
    </p>
  );
}

function FromAi({ children }: { children: ReactNode }) {
  return (
    <div className="flex gap-3">
      <span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-full bg-bg-ai text-icon-inverse">
        <Icon name="sparkles" size={14} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2.5 type-body-s text-text-primary">
        <p className="-mb-1.5 type-label-s text-text-ai">Vendora AI</p>
        {children}
      </div>
    </div>
  );
}

/** Figma "Searching products…" (the icon doesn't spin: the project's motion rules). */
function Working({ text, onStop }: { text: string; onStop?: () => void }) {
  return (
    <div className="flex min-h-8 items-center gap-2">
      <Icon name="loader" size={16} className="text-icon-ai" />
      <span className="flex-1 type-label-s text-text-ai">{text}</span>
      {onStop && (
        <Button variant="ghost" size="s" icon="x" onClick={onStop}>
          Stop
        </Button>
      )}
    </div>
  );
}

function AiAnswer({ answer: a, onStop, onRetry }: { answer: Answer; onStop: () => void; onRetry: (() => void) | null }) {
  const again = onRetry && (
    <Button variant="outline" size="s" icon="rotate-ccw" onClick={onRetry}>
      Try again
    </Button>
  );
  return (
    <FromAi>
      {a.text && <AnswerText text={a.text} writing={a.state === "writing"} cards={a.cards} />}
      {a.cards && <AnswerCards cards={a.cards} />}
      {a.state === "writing" && <Working text={a.note ?? (a.text ? "Writing…" : "Thinking…")} onStop={onStop} />}
      {a.state === "stopped" && (
        <div className="flex flex-wrap items-center gap-3">
          <p className="type-body-xs text-text-secondary">This answer was stopped.</p>
          {again}
        </div>
      )}
      {a.state === "failed" && (
        <div className="flex flex-col items-start gap-3">
          <Alert tone="warning" role="alert" className="w-full">
            {a.note}
          </Alert>
          {again}
        </div>
      )}
    </FromAi>
  );
}

/** The question box grows with its text, up to five lines (a <textarea> doesn't do this by itself in every browser yet). */
function fitHeight(el: HTMLTextAreaElement) {
  el.style.height = "auto";
  el.style.height = `${el.scrollHeight}px`;
}

function Composer({ chat, box, placeholder, label }: { chat: ChatApi; box: React.RefObject<HTMLTextAreaElement | null>; placeholder: string; label: string }) {
  const { draft, setDraft, writing, pause } = chat;
  const note = useId();
  useEffect(() => {
    if (box.current) fitHeight(box.current);
  }, [box, draft]);
  const canSend = draft.trim() !== "" && !writing && !pause && !chat.waiting;
  const send = () => {
    if (!canSend) return;
    chat.ask(draft);
    setDraft("");
    box.current?.focus();
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
      className="flex flex-col gap-2 border-t border-border-default bg-bg-page px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 md:pb-4"
    >
      <div className={cn("flex min-h-13 items-end gap-2 rounded-xl pl-4 pr-2 inset-ring-2 inset-ring-border-ai focus-within:inset-ring-bg-ai", pause ? "bg-bg-subtle" : "bg-bg-page")}>
        <textarea
          ref={box}
          rows={1}
          value={draft}
          maxLength={QUESTION_MAX}
          disabled={Boolean(pause)}
          enterKeyHint="send"
          aria-label={label}
          aria-describedby={note}
          placeholder={pause?.placeholder ?? placeholder}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            // Enter sends, Shift+Enter starts a new line. Not while choosing characters in an input method (Japanese, Chinese…).
            if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            send();
          }}
          className="max-h-30 min-w-0 flex-1 resize-none self-center bg-transparent py-1.5 type-body-m text-text-primary outline-none placeholder:text-text-muted disabled:cursor-not-allowed"
        />
        <button
          type="submit"
          aria-label="Send"
          // aria-disabled, not disabled: switching it off under a keyboard user's finger would lose their place.
          aria-disabled={!canSend || undefined}
          className="mb-2 flex size-9 shrink-0 items-center justify-center rounded-md bg-bg-ai text-icon-inverse hover:bg-bg-ai/90 aria-disabled:opacity-50"
        >
          <Icon name="send" size={18} />
        </button>
      </div>
      <p id={note} className="text-center type-body-xs text-text-secondary">
        {footNote(chat.status)}
      </p>
    </form>
  );
}
