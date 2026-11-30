import { useMemo, useState, type ReactNode } from "react";
import { Modal } from "@/components/ui/Modal";
import { AssistantContext, type AssistantKind } from "./assistantContext";

const COPY: Record<AssistantKind, { title: string; description: string }> = {
  shop: {
    title: "Vendora AI is on its way",
    description: "The shopping assistant opens here: it finds products, compares them and tracks your orders. It's being built next."
  },
  data: {
    title: "Ask your data is on its way",
    description: "Ask questions about your store's sales, orders and stock in plain words. It opens here once this area is built."
  }
};

/** Until the AI panels are built (F5–F7), the AI buttons say so in the shared Modal instead of doing nothing. */
export function AssistantProvider({ children }: { children: ReactNode }) {
  const [kind, setKind] = useState<AssistantKind | null>(null);
  const value = useMemo(() => ({ open: (k: AssistantKind = "shop") => setKind(k) }), []);
  const copy = COPY[kind ?? "shop"];
  return (
    <AssistantContext.Provider value={value}>
      {children}
      <Modal open={kind !== null} onOpenChange={(o) => !o && setKind(null)} tone="ai" title={copy.title} description={copy.description} />
    </AssistantContext.Provider>
  );
}
