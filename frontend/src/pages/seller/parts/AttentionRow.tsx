import type { ReactNode } from "react";
import { Icon, type IconName } from "@/components/icons/Icon";
import { cn } from "@/lib/cn";

export type AttentionTone = "danger" | "warn" | "info" | "ok" | "ai";

const TONE: Record<AttentionTone, string> = {
  danger: "bg-bg-danger-subtle text-icon-danger",
  warn: "bg-bg-warning-subtle text-icon-warning",
  info: "bg-bg-muted text-icon-primary",
  ok: "bg-bg-success-subtle text-icon-success",
  ai: "bg-bg-ai-subtle text-icon-ai"
};

/** Figma _dash.js attnRow: a 36 px icon circle, a title with a smaller line under it, and a button on the right. */
export function AttentionRow({ icon, tone, title, detail, children }: { icon: IconName; tone: AttentionTone; title: ReactNode; detail?: ReactNode; children?: ReactNode }) {
  return (
    <li className="flex items-center gap-3 border-b border-border-default py-3 last:border-b-0">
      <span aria-hidden className={cn("flex size-9 shrink-0 items-center justify-center rounded-full", TONE[tone])}>
        <Icon name={icon} size={18} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="type-label-s break-words text-text-primary">{title}</p>
        {detail && <p className="type-body-xs break-words text-text-secondary">{detail}</p>}
      </div>
      {children}
    </li>
  );
}
