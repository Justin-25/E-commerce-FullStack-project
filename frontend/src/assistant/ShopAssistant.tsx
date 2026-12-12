import { useImperativeHandle, useRef, useState, type Ref } from "react";
import { Link, useLocation } from "react-router";
import { safeNext, withNext } from "@/auth/authUtils";
import { useMe } from "@/auth/session";
import { ChatPanel } from "./ChatPanel";
import { greeting } from "./chatState";
import { useChat } from "./useChat";

export type ShopAssistantHandle = {
  open: (ideas?: string[]) => void;
  ask: (question: string, productId?: string) => void;
};

/** The shopper's assistant: products and policies for everyone; signed in, also your own orders and cart. */
export function ShopAssistant({ ref }: { ref: Ref<ShopAssistantHandle> }) {
  const location = useLocation();
  // The page (history entry) it was opened on. Following a link in an answer closes it; Back opens it again there.
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  const [ideas, setIdeas] = useState<string[] | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const open = openedOn === location.key;

  const me = useMe();
  // The API can't be reached: go on as a visitor (the panel then says so itself).
  const owner = me.data === undefined ? (me.isError ? null : undefined) : (me.data?.id ?? null);
  const chat = useChat("shopper", owner, open);

  const show = (pageIdeas: string[] | null) => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setIdeas(pageIdeas);
    setOpenedOn(location.key);
  };
  useImperativeHandle(ref, () => ({
    open: (pageIdeas) => show(pageIdeas ?? null),
    ask: (question, productId) => {
      show(null);
      chat.ask(question, productId);
    }
  }));

  const signIn = withNext("/sign-in", safeNext(location.pathname + location.search));
  const hello = greeting(me.data ? (me.data.name.trim().split(/\s+/)[0] ?? "") : null);
  return (
    <ChatPanel
      open={open}
      onClose={() => setOpenedOn(null)}
      chat={chat}
      opener={() => opener.current}
      title="Vendora AI"
      subtitle="Answers from live store data"
      privacy={
        me.data ? (
          "Signed in · only you can see your orders and cart"
        ) : (
          <>
            Signed out · products and store policies only ·{" "}
            <Link to={signIn} className="rounded-sm type-label-xs text-text-ai underline underline-offset-2">
              Sign in
            </Link>
          </>
        )
      }
      greeting={hello.text}
      ideas={ideas ?? hello.ideas}
      signIn={me.data ? undefined : signIn}
      placeholder={me.data ? "Ask about products or orders…" : "Ask about products or policies…"}
    />
  );
}
