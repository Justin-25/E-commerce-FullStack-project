import type { ReactNode } from "react";
import { Icon, type IconName } from "@/components/icons/Icon";
import { cn } from "@/lib/cn";

export type AlertTone = "info" | "success" | "warning" | "danger" | "ai";

const TONE: Record<AlertTone, { box: string; icon: IconName; color: string }> = {
  info: { box: "bg-bg-subtle", icon: "info", color: "text-text-primary" },
  success: { box: "bg-bg-success-subtle", icon: "circle-check", color: "text-text-success" },
  warning: { box: "bg-bg-warning-subtle", icon: "alert-triangle", color: "text-text-warning" },
  danger: { box: "bg-bg-danger-subtle", icon: "circle-x", color: "text-text-danger" },
  ai: { box: "bg-bg-ai-subtle", icon: "sparkles", color: "text-text-ai" }
};

type Props = {
  tone?: AlertTone;
  title?: ReactNode;
  children?: ReactNode;
  /** A button or link on the right. */
  action?: ReactNode;
  /** "alert" only for something that just went wrong and must be heard right away; on-page notes need no role. */
  role?: "alert" | "status";
  className?: string;
};

/** Figma "Alert": a tinted box with an icon, a title (Label/S in the tone's color) and body text (Body/XS). */
export function Alert({ tone = "info", title, children, action, role, className }: Props) {
  const t = TONE[tone];
  return (
    <div role={role} className={cn("flex items-start gap-3 rounded-lg px-4 py-3.5", t.box, className)}>
      <Icon name={t.icon} size={20} className={t.color} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        {title && <p className={cn("type-label-s", t.color)}>{title}</p>}
        {children && <div className="type-body-xs text-text-primary">{children}</div>}
      </div>
      {action}
    </div>
  );
}
