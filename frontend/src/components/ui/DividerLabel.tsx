import { cn } from "@/lib/cn";

/** Figma "DividerLabel": ——— or ——— (Body/XS muted between two 1 px lines). */
export function DividerLabel({ children, className }: { children: string; className?: string }) {
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <span aria-hidden className="h-px flex-1 bg-border-default" />
      <span className="type-body-xs text-text-muted">{children}</span>
      <span aria-hidden className="h-px flex-1 bg-border-default" />
    </div>
  );
}
