import { useRef, useState } from "react";
import { useLocation } from "react-router";
import { useMe } from "@/auth/session";
import type { Scope } from "./assistantApi";
import { useChat } from "./useChat";

/**
 * What the shopper's assistant and "Ask your data" share: who is asking, their chat, and the page (history entry) the
 * panel was opened on. Following a link in an answer closes it; Back opens it again there.
 */
export function useAssistantPanel(scope: Scope) {
  const { key } = useLocation();
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const open = openedOn === key;
  const me = useMe();
  // The API can't be reached: go on as a visitor (the panel then says so itself).
  const owner = me.data === undefined ? (me.isError ? null : undefined) : (me.data?.id ?? null);
  const chat = useChat(scope, owner, open);
  return {
    me: me.data ?? null,
    chat,
    show: () => {
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setOpenedOn(key);
    },
    /** For ChatPanel. */
    panel: { open, onClose: () => setOpenedOn(null), chat, opener: () => opener.current }
  };
}
