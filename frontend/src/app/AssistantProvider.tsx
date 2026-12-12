import { useMemo, useRef, type ReactNode } from "react";
import { ShopAssistant } from "@/assistant/ShopAssistant";
import { AssistantContext, type Assistant } from "./assistantContext";

/** Around every page (Root.tsx), so any button can open Vendora AI and the chat stays while you move around the site. */
export function AssistantProvider({ children }: { children: ReactNode }) {
  const shop = useRef<Assistant>(null);
  // Always the same object, so the pages aren't drawn again for every piece of an answer.
  const value = useMemo<Assistant>(
    () => ({
      open: (options) => shop.current?.open(options),
      ask: (question, options) => shop.current?.ask(question, options)
    }),
    []
  );
  return (
    <AssistantContext.Provider value={value}>
      {children}
      <ShopAssistant ref={shop} />
    </AssistantContext.Provider>
  );
}
