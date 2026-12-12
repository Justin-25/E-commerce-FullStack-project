import { createContext, useContext } from "react";

/**
 * Opens Vendora AI from anywhere: "shop" is the shopper's assistant ("Ask AI", "Shop with AI", checkout help), "data" is
 * Seller Center's and Admin's "Ask your data".
 */
export type AssistantKind = "shop" | "data";

export type Assistant = {
  /** Opens the panel. `ideas`: questions to suggest there, when the page has better ones than the usual. */
  open: (kind?: AssistantKind, options?: { ideas?: string[] }) => void;
  /** Opens the shopper's panel and asks at once. With `productId`, the question is about that product ("Is it good value?"). */
  ask: (question: string, options?: { productId?: string }) => void;
};

export const AssistantContext = createContext<Assistant>({ open: () => {}, ask: () => {} });

export const useAssistant = () => useContext(AssistantContext);
