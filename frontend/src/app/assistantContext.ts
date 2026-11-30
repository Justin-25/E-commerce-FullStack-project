import { createContext, useContext } from "react";

/**
 * Opens Vendora AI from anywhere: "shop" is the shopper's assistant ("Ask AI", "Shop with AI", checkout help; F5),
 * "data" is Seller Center's and Admin's "Ask your data" (F6/F7).
 */
export type AssistantKind = "shop" | "data";

export const AssistantContext = createContext<{ open: (kind?: AssistantKind) => void }>({ open: () => {} });

export const useAssistant = () => useContext(AssistantContext);
