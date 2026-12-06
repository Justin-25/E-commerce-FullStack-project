import { createContext, useContext } from "react";

/** The API's wishlist limit (backend wishlist.service.ts WISHLIST_LIMIT): saving one more is refused with 409. */
export const WISHLIST_LIMIT = 200;

/** Opens the shared "Your wishlist is full" Modal (WishlistNoticeProvider, around every page in Root). */
export const WishlistNoticeContext = createContext<{ full: () => void }>({ full: () => {} });

export const useWishlistNotice = () => useContext(WishlistNoticeContext);
