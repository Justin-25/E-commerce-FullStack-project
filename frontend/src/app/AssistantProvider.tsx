import { useMemo, useRef, useState, type ReactNode } from "react";
import { ShopAssistant, type ShopAssistantHandle } from "@/assistant/ShopAssistant";
import { Modal } from "@/components/ui/Modal";
import { AssistantContext, type Assistant } from "./assistantContext";

/**
 * Around every page (Root.tsx), so any button can open Vendora AI and the chat stays while you move around the site.
 * "Ask your data" (Seller Center, Admin) joins in F5b; until then its button says so in the shared Modal.
 */
export function AssistantProvider({ children }: { children: ReactNode }) {
  const shop = useRef<ShopAssistantHandle>(null);
  const [dataOpen, setDataOpen] = useState(false);
  const value = useMemo<Assistant>(
    () => ({
      open: (kind = "shop", options) => (kind === "data" ? setDataOpen(true) : shop.current?.open(options?.ideas)),
      ask: (question, options) => shop.current?.ask(question, options?.productId)
    }),
    []
  );
  return (
    <AssistantContext.Provider value={value}>
      {children}
      <ShopAssistant ref={shop} />
      <Modal
        open={dataOpen}
        onOpenChange={setDataOpen}
        tone="ai"
        title="Ask your data is on its way"
        description="Ask questions about your store's sales, orders and stock in plain words. It opens here once this area is built."
      />
    </AssistantContext.Provider>
  );
}
