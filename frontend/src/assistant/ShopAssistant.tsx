import { useImperativeHandle, useState, type Ref } from "react";
import { Link, useLocation } from "react-router";
import type { Assistant } from "@/app/assistantContext";
import { safeNext, withNext } from "@/auth/authUtils";
import { ChatPanel } from "./ChatPanel";
import { greeting } from "./chatState";
import { useAssistantPanel } from "./useAssistantPanel";

/** The shopper's assistant: products and policies for everyone; signed in, also your own orders and cart. */
export function ShopAssistant({ ref }: { ref: Ref<Assistant> }) {
  const { me, chat, show, panel } = useAssistantPanel("shopper");
  const { pathname, search } = useLocation();
  const [ideas, setIdeas] = useState<string[] | null>(null);
  useImperativeHandle(ref, () => ({
    open: (options) => {
      setIdeas(options?.ideas ?? null);
      show();
    },
    ask: (question, options) => {
      setIdeas(null);
      show();
      chat.ask(question, options?.productId);
    }
  }));

  const signIn = withNext("/sign-in", safeNext(pathname + search));
  const hello = greeting(me ? (me.name.trim().split(/\s+/)[0] ?? "") : null);
  return (
    <ChatPanel
      {...panel}
      title="Vendora AI"
      subtitle="Answers from live store data"
      privacy={
        me ? (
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
      signIn={me ? undefined : signIn}
      boxLabel="Ask Vendora AI"
      placeholder={me ? "Ask about products or orders…" : "Ask about products or policies…"}
    />
  );
}
