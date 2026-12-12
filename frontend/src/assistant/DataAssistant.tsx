import { useImperativeHandle, useMemo, useRef, type ReactNode, type Ref } from "react";
import { DataAssistantContext, type DataAssistant } from "@/app/assistantContext";
import { ChatPanel } from "./ChatPanel";
import { dataTexts, type DataArea } from "./dataTexts";
import { useAssistantPanel } from "./useAssistantPanel";

/**
 * "Ask your data" around Seller Center or Admin: the sidebar's button and the dashboard's card open it. The same panel
 * as the shopper's assistant, with its own chat: a seller's store only, or the marketplace by an admin's roles.
 */
export function DataAssistantProvider({ area, children }: { area: DataArea; children: ReactNode }) {
  const panel = useRef<DataAssistant>(null);
  const value = useMemo<DataAssistant>(() => ({ open: () => panel.current?.open(), ask: (question) => panel.current?.ask(question) }), []);
  return (
    <DataAssistantContext.Provider value={value}>
      {children}
      <DataPanel ref={panel} area={area} />
    </DataAssistantContext.Provider>
  );
}

function DataPanel({ ref, area }: { ref: Ref<DataAssistant>; area: DataArea }) {
  const { me, chat, show, panel } = useAssistantPanel(area);
  useImperativeHandle(ref, () => ({
    open: show,
    ask: (question) => {
      show();
      chat.ask(question);
    }
  }));
  const { subtitle, privacy, greeting, ideas, placeholder } = dataTexts(area, me?.adminRoles);
  return <ChatPanel {...panel} title="Ask your data" subtitle={subtitle} privacy={privacy} greeting={greeting} ideas={ideas} boxLabel="Your question" placeholder={placeholder} />;
}
