import { createContext, useContext, useEffect } from "react";

/**
 * Where a Seller Center or Admin page can put its own buttons (Figma _dash.js: "Add product", "Save draft", "Publish"
 * in the top bar, after the search). DashboardLayout fills these in once its bars are on the page.
 */
export type DashSlots = { desktop: HTMLElement | null; phone: HTMLElement | null };

export const DashSlotsContext = createContext<DashSlots>({ desktop: null, phone: null });

export const useDashSlots = () => useContext(DashSlotsContext);

/** How a page replaces its route's title (`handle.title`) with its own; null gives the route's back. */
export const DashTitleContext = createContext<(title: string | null) => void>(() => {});

/**
 * A page's own heading, in the top bar (phones: above the page) and the browser tab: "Order #VD-21458" instead of the
 * route's "Order". The route's title comes back when the page goes.
 */
export function useDashTitle(title: string | null) {
  const set = useContext(DashTitleContext);
  useEffect(() => {
    set(title);
    return () => set(null);
  }, [set, title]);
}
