import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { api, unwrap } from "@/api/client";
import { useMe } from "@/auth/session";
import { useGuestCart, writeGuestCart } from "./guestCart";
import { mergeNoticeKey, type MergeNotice } from "./mergeNotice";
import { cartKey, type Cart } from "./useCart";

/**
 * At sign-in (any way: password, sign-up, two-step, Google's return…) a guest's browser cart is added to the account
 * cart (decided in M5) and then forgotten here. If the API can't be reached it stays in the browser and is tried
 * again next time. Around every page (Root).
 */
export function CartSync() {
  const me = useMe().data;
  const lines = useGuestCart();
  const client = useQueryClient();
  const busy = useRef(false);

  useEffect(() => {
    if (!me || !lines.length || busy.current) return;
    busy.current = true;
    void (async () => {
      try {
        const { cart, merge } = await unwrap(api.POST("/api/v1/cart/merge", { body: { items: lines } }));
        // A cart asked for before the merge would arrive without these items: drop it, keep the merged one.
        await client.cancelQueries({ queryKey: [...cartKey, me.id] });
        client.setQueryData<Cart>([...cartKey, me.id], cart);
        writeGuestCart([]);
        const changed = merge.skipped.length + merge.adjusted.length;
        if (changed) client.setQueryData<MergeNotice>(mergeNoticeKey, () => ({ changed }));
      } catch {
        // Kept in the browser; tried again at the next change or visit.
      } finally {
        busy.current = false;
      }
    })();
  }, [me, lines, client]);

  return null;
}
