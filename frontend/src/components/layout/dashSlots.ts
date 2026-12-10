import { createContext, useContext } from "react";

/**
 * Where a Seller Center or Admin page can put its own buttons (Figma _dash.js: "Add product", "Save draft", "Publish"
 * in the top bar, after the search). DashboardLayout fills these in once its bars are on the page.
 */
export type DashSlots = { desktop: HTMLElement | null; phone: HTMLElement | null };

export const DashSlotsContext = createContext<DashSlots>({ desktop: null, phone: null });

export const useDashSlots = () => useContext(DashSlotsContext);
