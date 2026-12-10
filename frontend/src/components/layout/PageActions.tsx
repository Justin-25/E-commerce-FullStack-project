import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { DESKTOP, useMediaQuery } from "@/lib/useMediaQuery";
import { useDashSlots } from "./dashSlots";

/**
 * A Seller Center or Admin page's own buttons: in the top bar after the search on desktops (Figma), beside the page's
 * title on phones. `phone={false}`: the page shows them its own way on phones (a bar at the bottom of a form).
 * Rendered in one place at a time, so each button is on the page once.
 */
export function PageActions({ children, phone = true }: { children: ReactNode; phone?: boolean }) {
  const slots = useDashSlots();
  const wide = useMediaQuery(DESKTOP);
  const target = wide ? slots.desktop : phone ? slots.phone : null;
  return target ? createPortal(children, target) : null;
}
