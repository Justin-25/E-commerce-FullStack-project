import { QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { useSignedOutSync } from "@/auth/session";
import { AssistantProvider } from "./AssistantProvider";
import { createQueryClient } from "./queryClient";

function SignedOutSync() {
  useSignedOutSync();
  return null;
}

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(createQueryClient);
  return (
    <QueryClientProvider client={client}>
      <SignedOutSync />
      <AssistantProvider>{children}</AssistantProvider>
    </QueryClientProvider>
  );
}
