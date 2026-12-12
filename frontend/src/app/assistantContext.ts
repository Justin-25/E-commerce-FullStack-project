import { createContext, useContext } from "react";

/** What a page can ask of the shopper's assistant (Root.tsx): "Ask AI", "Shop with AI", checkout help, product questions. */
export type Assistant = {
  /** Opens the panel. `ideas`: questions to suggest there, when the page has better ones than the usual. */
  open: (options?: { ideas?: string[] }) => void;
  /** Opens the panel and asks at once. With `productId`, the question is about that product ("Is it good value?"). */
  ask: (question: string, options?: { productId?: string }) => void;
};

export const AssistantContext = createContext<Assistant>({ open: () => {}, ask: () => {} });

export const useAssistant = () => useContext(AssistantContext);

/** "Ask your data", inside Seller Center and Admin (DashboardLayout): a seller's own store, or an admin's marketplace. */
export type DataAssistant = {
  open: () => void;
  ask: (question: string) => void;
};

export const DataAssistantContext = createContext<DataAssistant>({ open: () => {}, ask: () => {} });

export const useDataAssistant = () => useContext(DataAssistantContext);
