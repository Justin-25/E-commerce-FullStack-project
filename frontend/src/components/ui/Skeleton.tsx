import { cn } from "@/lib/cn";

/**
 * A grey block where content is loading. It doesn't shimmer or pulse: the project's motion rules have no looping
 * animations. Pages put `aria-busy` on the region and a visually hidden "Loading…" for screen readers.
 */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("bg-bg-muted", !className?.includes("rounded") && "rounded-md", className)} />;
}
