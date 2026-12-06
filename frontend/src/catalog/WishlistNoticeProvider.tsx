import { useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { Modal } from "@/components/ui/Modal";
import { WISHLIST_LIMIT, WishlistNoticeContext } from "./wishlistNotice";

/**
 * A heart pressed when the wishlist is already full is refused by the API (409). Every heart on the site (product cards,
 * the Product page) says why in this one shared Modal instead of just flipping back.
 */
export function WishlistNoticeProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const value = useMemo(() => ({ full: () => setOpen(true) }), []);
  return (
    <WishlistNoticeContext.Provider value={value}>
      {children}
      <Modal
        open={open}
        onOpenChange={setOpen}
        title="Your wishlist is full"
        description={`It holds up to ${WISHLIST_LIMIT} items. Remove something you no longer want, then save this one.`}
        confirmLabel="Open wishlist"
        cancelLabel="Not now"
        onConfirm={() => {
          setOpen(false);
          void navigate("/wishlist");
        }}
      />
    </WishlistNoticeContext.Provider>
  );
}
